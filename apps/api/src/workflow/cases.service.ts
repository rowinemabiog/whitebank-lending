import {
  BeforeApplicationShutdown,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, In, Not, type EntityManager, type FindOptionsWhere } from 'typeorm';
import { EventBus, type DomainEvent, type EventName, type LoanTerms } from '../common/events';
import { Decimal, formatAmount } from '../common/money';
import { DecisionsService } from '../decisioning';
import type { StaffPrincipal } from '../platform';
import { ProductsService } from '../products';
import {
  Case,
  CaseActivity,
  CaseDocumentRequest,
  CaseRecommendation,
  CLOSED_STAGES,
  REASON_CODES,
  type ApprovalAction,
  type CaseChannel,
  type CaseStage,
  type DocumentType,
  type ReasonCode,
  type RecommendationDecision,
} from './case.entity';

export const CASE_STATUSES = ['open', 'closed', 'all'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export type CaseView = Case & { productName: string };
export type CaseDetail = CaseView & {
  activity: CaseActivity[];
  recommendation: CaseRecommendation | null;
  documentRequest: CaseDocumentRequest | null;
};

export type AwaitingApproval = CaseView & {
  grade: string | null;
  recommendation: CaseRecommendation;
};

export interface ApprovalDecision {
  action: ApprovalAction;
  stage: CaseStage;
  decidedBy: string;
  decidedAt: Date;
}

export interface RecommendInput {
  decision: RecommendationDecision;
  amount?: string;
  tenorMonths?: number;
  reasonCode?: ReasonCode;
  rationale: string;
}

/** Fixed openings the staff page matches to pick its alert (design decision 11). */
export const NEEDS_REASON = 'This differs from the AI recommendation';
export const OUTSIDE_LIMITS = "Outside the product's limits";
export const ABOVE_AUTHORITY = 'Above your authority';

const NO_OPEN_REQUEST = 'No document request is open for this application';

const REQUEST_ACTIONS: Record<DocumentType, string> = {
  bank_statements: 'Requested bank statements, 3 months',
};

const notIn = (stage: CaseStage, expected: CaseStage) =>
  new ConflictException(`The case is in ${stage}, not ${expected}`);
const waiting = () => new ConflictException("The case is waiting for the borrower's documents");

const wholePesos = (d: Decimal) => `₱${formatAmount(d).split('.')[0]}`;

const recommendedAction = (r: CaseRecommendation) =>
  (r.decision === 'decline'
    ? 'Recommended decline'
    : `Recommended ${r.decision === 'approve' ? 'approval' : 'counter-offer'} ${wholePesos(r.amount!)} / ${r.tenorMonths} months`) +
  (r.override ? ` · override: ${REASON_CODES[r.reasonCode!]}` : '');

const approvedAction = (r: CaseRecommendation) =>
  `Approved ${r.decision === 'counter' ? 'counter-offer ' : ''}${wholePesos(r.amount!)} / ${r.tenorMonths} months within authority`;

const APPROVAL_STAGE: Record<ApprovalAction, CaseStage> = {
  approve: 'offer',
  return: 'review',
  decline: 'declined',
};

const aboveAuthority = (
  amount: Decimal,
  grade: string | null,
  authority: StaffPrincipal['approvalAuthority'],
) =>
  new ForbiddenException(
    authority
      ? `${ABOVE_AUTHORITY}: ${wholePesos(amount)} ${grade ? `at grade ${grade}` : 'with no grade'}. Your limit is ${wholePesos(authority.limit)}, grades ${authority.grades.join(', ')}.`
      : `${ABOVE_AUTHORITY}: you have no approval authority.`,
  );

type EventStage = Exclude<CaseStage, 'submitted' | 'approval'>;

interface Move {
  from: readonly CaseStage[];
  to: EventStage;
}

const DECISION: Record<DomainEvent<'DecisionMade'>['payload']['outcome'], Move> = {
  approved: { from: ['submitted', 'review'], to: 'offer' },
  referred: { from: ['submitted'], to: 'review' },
  declined: { from: ['submitted', 'review'], to: 'declined' },
};

export const CASE_ACTIONS: Record<EventStage, string> = {
  offer: 'Approved; offer ready',
  review: 'Referred for review',
  declined: 'Declined',
  documentation: 'Offer accepted',
  booking: 'Agreement signed',
  pending_checker: 'Booking submitted for checker',
  disbursed: 'Loan booked in core',
};

const CHANNEL_TEXT: Record<CaseChannel, string> = {
  mobile: 'mobile app',
  web: 'web app',
  branch: 'branch',
  email_file: 'email or file',
};

export const SIMULATED_ACTIONS = ['upload-statements', 'accept-offer', 'sign'] as const;
export type SimulatedAction = (typeof SIMULATED_ACTIONS)[number];

export const simulatedActionFor = (c: {
  stage: CaseStage;
  documentRequest: unknown;
}): SimulatedAction | null =>
  c.stage === 'review' && c.documentRequest
    ? 'upload-statements'
    : c.stage === 'offer'
      ? 'accept-offer'
      : c.stage === 'documentation'
        ? 'sign'
        : null;

export const submittedAction = (channel: CaseChannel) =>
  `Application submitted from ${CHANNEL_TEXT[channel]}`;

const offered = (t: LoanTerms) => ({ offeredAmount: t.amount, offeredTenorMonths: t.tenorMonths });

type ApplicationEvent = DomainEvent<Exclude<EventName, 'ApplicationSubmitted'>>;

@Injectable()
export class CasesService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger('workflow');
  // ponytail: one global queue keeps handlers in publish order; a queue per application if throughput matters.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly bus: EventBus,
    private readonly db: DataSource,
    private readonly products: ProductsService,
    private readonly decisions: DecisionsService,
  ) {}

  onModuleInit(): void {
    const on = <N extends EventName>(name: N, handle: (e: DomainEvent<N>) => Promise<void>) =>
      this.bus.on(name, 'workflow.cases', (e) => {
        const run = this.queue.then(() => handle(e));
        this.queue = run.catch(() => undefined);
        return run;
      });
    on('ApplicationSubmitted', (e) => this.open(e));
    on('DecisionMade', (e) => {
      const t = e.payload.outcome === 'approved' ? e.payload.recommendedTerms : null;
      return this.move(e, DECISION[e.payload.outcome], 'System', t && offered(t));
    });
    on('OfferAccepted', (e) => this.move(e, { from: ['offer'], to: 'documentation' }));
    on('AgreementSigned', (e) => this.move(e, { from: ['offer', 'documentation'], to: 'booking' }));
    on('BookingSubmitted', (e) =>
      this.move(e, { from: ['booking'], to: 'pending_checker' }, e.payload.makerName),
    );
    on('LoanBooked', (e) =>
      this.move(e, { from: ['pending_checker'], to: 'disbursed' }, e.payload.checkerName),
    );
  }

  // In-flight transitions finish before TypeORM closes the connection (onApplicationShutdown).
  beforeApplicationShutdown(): Promise<unknown> {
    return this.queue;
  }

  private async open({
    id,
    tenantId,
    occurredAt,
    payload: p,
  }: DomainEvent<'ApplicationSubmitted'>) {
    await this.db.transaction(async (tx) => {
      const { raw } = await tx
        .createQueryBuilder()
        .insert()
        .into(Case)
        .values({
          tenantId,
          applicationId: p.applicationId,
          displayName: p.displayName,
          productCode: p.productCode,
          productVersion: p.productVersion,
          amount: p.amount,
          tenorMonths: p.tenorMonths,
          channel: p.channel,
          stage: 'submitted',
          submittedAt: occurredAt,
        })
        .orIgnore()
        .returning('id')
        .execute();
      const caseId = (raw as { id: string }[])[0]?.id;
      if (!caseId) return;
      await tx.insert(CaseActivity, {
        tenantId,
        caseId,
        actor: p.assistedByName ?? 'System',
        action: submittedAction(p.channel),
        occurredAt,
        stageBefore: null,
        stageAfter: 'submitted',
        eventId: id,
      });
    });
  }

  private async move(
    e: ApplicationEvent,
    { from, to }: Move,
    actor = 'System',
    terms: Pick<Case, 'offeredAmount' | 'offeredTenorMonths'> | null = null,
  ) {
    await this.db.transaction(async (tx) => {
      const c = await tx.findOne(Case, {
        where: { tenantId: e.tenantId, applicationId: e.payload.applicationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!c || !from.includes(c.stage)) {
        // Never the payload: it can hold personal data (ADR-0005 R3).
        this.logger.warn(`event ${e.id} ${e.name} ignored: case ${c?.stage ?? 'not found'}`);
        return;
      }
      await tx.update(
        Case,
        { id: c.id, tenantId: c.tenantId },
        { stage: to, updatedAt: new Date(), ...terms },
      );
      await tx.insert(CaseActivity, {
        tenantId: c.tenantId,
        caseId: c.id,
        actor,
        action: CASE_ACTIONS[to],
        occurredAt: e.occurredAt,
        stageBefore: c.stage,
        stageAfter: to,
        eventId: e.id,
      });
    });
  }

  async recommend(
    staff: StaffPrincipal,
    caseId: string,
    input: RecommendInput,
  ): Promise<CaseRecommendation | null> {
    const c = await this.db.getRepository(Case).findOneBy({ tenantId: staff.tenantId, id: caseId });
    if (!c) return null;
    if (c.stage !== 'review') throw notIn(c.stage, 'review');

    const priced = input.decision !== 'decline';
    const { amount: rawAmount, tenorMonths } = input;
    if (!priced && (rawAmount != null || tenorMonths != null))
      throw new UnprocessableEntityException('A decline takes no amount or tenor');
    if (priced && (rawAmount == null || tenorMonths == null))
      throw new UnprocessableEntityException(`${input.decision} needs an amount and a tenor`);
    const amount = priced ? new Decimal(rawAmount!) : null;
    const tenor = priced ? tenorMonths! : null;
    if (input.decision === 'approve' && (!amount!.eq(c.amount) || tenor !== c.tenorMonths))
      throw new UnprocessableEntityException(
        'An approval must equal the requested amount and tenor; use counter for other terms',
      );
    const [p, d] = await Promise.all([
      this.products.getVersion(c.tenantId, c.productCode, c.productVersion),
      this.decisions.findByApplication(c.tenantId, c.applicationId),
    ]);
    if (!p) throw new Error(`case ${c.id} has no product version`);
    if (
      priced &&
      (amount!.lt(p.minAmount) ||
        amount!.gt(p.maxAmount) ||
        tenor! < p.minTenorMonths ||
        tenor! > p.maxTenorMonths)
    )
      throw new UnprocessableEntityException(
        `${OUTSIDE_LIMITS}: ${formatAmount(p.minAmount)} to ${formatAmount(p.maxAmount)} over ${p.minTenorMonths} to ${p.maxTenorMonths} months`,
      );
    const aiAmount = d?.recommendedAmount ?? null;
    const aiTenorMonths = d?.recommendedTenorMonths ?? null;
    const override = priced
      ? !aiAmount || !amount!.eq(aiAmount) || tenor !== aiTenorMonths
      : !!aiAmount;
    if (override && !input.reasonCode)
      throw new UnprocessableEntityException(`${NEEDS_REASON}; choose a reason code`);

    return this.db.transaction(async (tx) => {
      const locked = await tx.findOne(Case, {
        where: { tenantId: c.tenantId, id: c.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (locked!.stage !== 'review') throw notIn(locked!.stage, 'review');
      if (await this.openRequestOf(tx, c)) throw waiting();
      const now = new Date();
      const rec = await tx.save(
        tx.create(CaseRecommendation, {
          tenantId: c.tenantId,
          caseId: c.id,
          decision: input.decision,
          amount,
          tenorMonths: tenor,
          reasonCode: input.reasonCode ?? null,
          rationale: input.rationale,
          override,
          aiAmount,
          aiTenorMonths,
          recommendedByUserId: staff.userId,
          recommendedByName: staff.displayName,
          createdAt: now,
        }),
      );
      await tx.update(
        Case,
        { id: c.id, tenantId: c.tenantId },
        { stage: 'approval', updatedAt: now },
      );
      await tx.insert(CaseActivity, {
        tenantId: c.tenantId,
        caseId: c.id,
        actor: staff.displayName,
        action: recommendedAction(rec),
        occurredAt: now,
        stageBefore: 'review',
        stageAfter: 'approval',
        eventId: null,
      });
      return rec;
    });
  }

  async decide(
    staff: StaffPrincipal,
    caseId: string,
    action: ApprovalAction,
  ): Promise<ApprovalDecision | null> {
    const found = await this.db
      .getRepository(Case)
      .findOneBy({ tenantId: staff.tenantId, id: caseId });
    if (!found) return null;
    // Outside the transaction: these services take a second pooled connection while it holds one.
    const [d, p] =
      action === 'approve'
        ? await Promise.all([
            this.decisions.findByApplication(found.tenantId, found.applicationId),
            this.products.getVersion(found.tenantId, found.productCode, found.productVersion),
          ])
        : [null, null];
    const grade = d?.grade ?? null;

    const result = await this.db.transaction(async (tx) => {
      const c = (await tx.findOne(Case, {
        where: { tenantId: found.tenantId, id: found.id },
        lock: { mode: 'pessimistic_write' },
      }))!;
      if (c.stage !== 'approval') throw notIn(c.stage, 'approval');
      const rec = await tx.findOneOrFail(CaseRecommendation, {
        where: { tenantId: c.tenantId, caseId: c.id },
        order: { createdAt: 'DESC', id: 'DESC' },
      });
      if (rec.recommendedByUserId === staff.userId)
        throw new ForbiddenException('You recommended this case; another approver must decide it');

      if (action === 'approve' && rec.decision === 'decline')
        throw new UnprocessableEntityException(
          'A decline recommendation can only be declined or returned',
        );
      if (action === 'decline' && rec.decision !== 'decline')
        throw new UnprocessableEntityException('Only a decline recommendation can be declined');

      let terms: LoanTerms | null = null;
      if (action === 'approve') {
        const authority = staff.approvalAuthority;
        if (
          !authority ||
          !grade ||
          rec.amount!.gt(authority.limit) ||
          !authority.grades.includes(grade)
        )
          throw aboveAuthority(rec.amount!, grade, authority);
        const rate = p?.rates.find((r) => r.grade === grade)?.annualRate;
        if (!rate) throw new Error(`case ${c.id} has no rate for grade ${grade}`);
        terms = { amount: rec.amount!, tenorMonths: rec.tenorMonths!, annualRate: rate };
      }

      const now = new Date();
      const stage = APPROVAL_STAGE[action];
      await tx.update(
        CaseRecommendation,
        { id: rec.id, tenantId: c.tenantId },
        {
          approvalAction: action,
          decidedByUserId: staff.userId,
          decidedByName: staff.displayName,
          decidedAt: now,
        },
      );
      await tx.update(
        Case,
        { id: c.id, tenantId: c.tenantId },
        {
          stage,
          updatedAt: now,
          ...(terms && offered(terms)),
        },
      );
      await tx.insert(CaseActivity, {
        tenantId: c.tenantId,
        caseId: c.id,
        actor: staff.displayName,
        action:
          action === 'approve'
            ? approvedAction(rec)
            : action === 'return'
              ? 'Returned to officer'
              : 'Declined by approver',
        occurredAt: now,
        stageBefore: 'approval',
        stageAfter: stage,
        eventId: null,
      });
      const decision: ApprovalDecision = {
        action,
        stage,
        decidedBy: staff.displayName,
        decidedAt: now,
      };
      return { applicationId: c.applicationId, terms, decision };
    });
    if (result.terms)
      this.bus.publish('CaseApproved', staff.tenantId, {
        applicationId: result.applicationId,
        approvedTerms: result.terms,
      });
    return result.decision;
  }

  async awaitingApproval(tenantId: string): Promise<AwaitingApproval[]> {
    const cases = await this.inStage(tenantId, 'approval');
    if (!cases.length) return [];
    const [recs, decisions] = await Promise.all([
      this.db.getRepository(CaseRecommendation).find({
        where: { tenantId, caseId: In(cases.map((c) => c.id)) },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      Promise.all(cases.map((c) => this.decisions.findByApplication(tenantId, c.applicationId))),
    ]);
    const latest = new Map(recs.map((r) => [r.caseId, r]));
    return cases.map((c, i) => ({
      ...c,
      grade: decisions[i]?.grade ?? null,
      recommendation: latest.get(c.id)!,
    }));
  }

  requestDocuments(
    staff: StaffPrincipal,
    caseId: string,
    documentType: DocumentType,
  ): Promise<CaseDocumentRequest | null> {
    return this.db.transaction(async (tx) => {
      const c = await tx.findOne(Case, {
        where: { tenantId: staff.tenantId, id: caseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!c) return null;
      if (c.stage !== 'review') throw notIn(c.stage, 'review');
      if (await this.openRequestOf(tx, c)) throw waiting();
      const now = new Date();
      const request = await tx.save(
        tx.create(CaseDocumentRequest, {
          tenantId: c.tenantId,
          caseId: c.id,
          documentType,
          status: 'open',
          requestedByUserId: staff.userId,
          requestedByName: staff.displayName,
          createdAt: now,
          fulfilledAt: null,
        }),
      );
      await this.note(tx, c, staff.displayName, REQUEST_ACTIONS[documentType], now);
      return request;
    });
  }

  async openRequest(
    tenantId: string,
    applicationId: string,
  ): Promise<{ id: string; documentType: DocumentType } | null> {
    const c = await this.db.getRepository(Case).findOneBy({ tenantId, applicationId });
    const r = c && (await this.openRequestOf(this.db.manager, c));
    return r ? { id: r.id, documentType: r.documentType } : null;
  }

  fulfilRequest<T>(
    tenantId: string,
    applicationId: string,
    systemAction: string,
    storeInSameTransaction: (tx: EntityManager, requestId: string) => Promise<T>,
    borrowerAction = 'Uploaded bank statements in the app',
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      const c = await tx.findOne(Case, {
        where: { tenantId, applicationId },
        lock: { mode: 'pessimistic_write' },
      });
      const request = c?.stage === 'review' && (await this.openRequestOf(tx, c));
      if (!request) throw new ConflictException(NO_OPEN_REQUEST);
      const result = await storeInSameTransaction(tx, request.id);
      const now = new Date();
      await tx.update(
        CaseDocumentRequest,
        { id: request.id, tenantId },
        { status: 'fulfilled', fulfilledAt: now },
      );
      await this.note(tx, c!, c!.displayName, borrowerAction, now);
      await this.note(tx, c!, 'System', systemAction, now);
      return result;
    });
  }

  async noteBorrower(
    tenantId: string,
    applicationId: string,
    action: string,
    occurredAt: Date,
  ): Promise<void> {
    const c = await this.db.getRepository(Case).findOneByOrFail({ tenantId, applicationId });
    await this.note(this.db.manager, c, c.displayName, action, occurredAt);
  }

  private openRequestOf(tx: EntityManager, c: Case) {
    return tx.findOneBy(CaseDocumentRequest, {
      tenantId: c.tenantId,
      caseId: c.id,
      status: 'open',
    });
  }

  private note(tx: EntityManager, c: Case, actor: string, action: string, occurredAt: Date) {
    return tx.insert(CaseActivity, {
      tenantId: c.tenantId,
      caseId: c.id,
      actor,
      action,
      occurredAt,
      stageBefore: c.stage,
      stageAfter: c.stage,
      eventId: null,
    });
  }

  async stageOf(tenantId: string, applicationId: string): Promise<CaseStage | null> {
    const c = await this.db.getRepository(Case).findOneBy({ tenantId, applicationId });
    return c?.stage ?? null;
  }

  list(tenantId: string, status: CaseStatus): Promise<CaseView[]> {
    const stage =
      status === 'open'
        ? Not(In(CLOSED_STAGES))
        : status === 'closed'
          ? In(CLOSED_STAGES)
          : undefined;
    return this.views(tenantId, stage);
  }

  inStage(tenantId: string, stage: CaseStage): Promise<CaseView[]> {
    return this.views(tenantId, stage);
  }

  private async views(
    tenantId: string,
    stage: FindOptionsWhere<Case>['stage'],
  ): Promise<CaseView[]> {
    const [rows, name] = await Promise.all([
      this.db
        .getRepository(Case)
        .find({ where: { tenantId, stage }, order: { submittedAt: 'DESC' } }),
      this.productName(tenantId),
    ]);
    return rows.map((c) => ({ ...c, productName: name(c.productCode) }));
  }

  async get(tenantId: string, id: string): Promise<CaseDetail | null> {
    const c = await this.db.getRepository(Case).findOneBy({ tenantId, id });
    if (!c) return null;
    const [activity, recommendation, documentRequest, name] = await Promise.all([
      this.db.getRepository(CaseActivity).find({
        where: { tenantId, caseId: id },
        order: { occurredAt: 'ASC', id: 'ASC' },
      }),
      this.db.getRepository(CaseRecommendation).findOne({
        where: { tenantId, caseId: id },
        order: { createdAt: 'DESC', id: 'DESC' },
      }),
      this.openRequestOf(this.db.manager, c),
      this.productName(tenantId),
    ]);
    return { ...c, productName: name(c.productCode), activity, recommendation, documentRequest };
  }

  // ponytail: latest version's name; getVersion per case if names start changing between versions.
  private async productName(tenantId: string) {
    const names = new Map((await this.products.list(tenantId)).map((p) => [p.code, p.name]));
    return (code: string) => names.get(code) ?? code;
  }
}
