import { BeforeApplicationShutdown, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource, In, Not, type FindOptionsWhere } from 'typeorm';
import { EventBus, type DomainEvent, type EventName } from '../common/events';
import { ProductsService } from '../products';
import { Case, CaseActivity, CLOSED_STAGES, type CaseChannel, type CaseStage } from './case.entity';

export const CASE_STATUSES = ['open', 'closed', 'all'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export type CaseView = Case & { productName: string };
export type CaseDetail = CaseView & { activity: CaseActivity[] };

interface Move {
  from: readonly CaseStage[];
  to: CaseStage;
}

const DECISION: Record<DomainEvent<'DecisionMade'>['payload']['outcome'], Move> = {
  approved: { from: ['submitted', 'review'], to: 'offer' },
  referred: { from: ['submitted'], to: 'review' },
  declined: { from: ['submitted', 'review'], to: 'declined' },
};

export const CASE_ACTIONS: Record<Exclude<CaseStage, 'submitted'>, string> = {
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

export const submittedAction = (channel: CaseChannel) =>
  `Application submitted from ${CHANNEL_TEXT[channel]}`;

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
  ) {}

  onModuleInit(): void {
    const on = <N extends EventName>(name: N, handle: (e: DomainEvent<N>) => Promise<void>) =>
      this.bus.on(name, 'workflow.cases', (e) => {
        const run = this.queue.then(() => handle(e));
        this.queue = run.catch(() => undefined);
        return run;
      });
    on('ApplicationSubmitted', (e) => this.open(e));
    on('DecisionMade', (e) => this.move(e, DECISION[e.payload.outcome]));
    on('OfferAccepted', (e) => this.move(e, { from: ['offer'], to: 'documentation' }));
    on('AgreementSigned', (e) => this.move(e, { from: ['offer', 'documentation'], to: 'booking' }));
    on('BookingSubmitted', (e) => this.move(e, { from: ['booking'], to: 'pending_checker' }));
    on('LoanBooked', (e) => this.move(e, { from: ['pending_checker'], to: 'disbursed' }));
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
        actor: 'System',
        action: submittedAction(p.channel),
        occurredAt,
        stageBefore: null,
        stageAfter: 'submitted',
        eventId: id,
      });
    });
  }

  private async move(e: ApplicationEvent, { from, to }: Move) {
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
        { stage: to, updatedAt: new Date() },
      );
      await tx.insert(CaseActivity, {
        tenantId: c.tenantId,
        caseId: c.id,
        actor: 'System',
        action: CASE_ACTIONS[to as Exclude<CaseStage, 'submitted'>],
        occurredAt: e.occurredAt,
        stageBefore: c.stage,
        stageAfter: to,
        eventId: e.id,
      });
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
    const [activity, name] = await Promise.all([
      this.db.getRepository(CaseActivity).find({
        where: { tenantId, caseId: id },
        order: { occurredAt: 'ASC', id: 'ASC' },
      }),
      this.productName(tenantId),
    ]);
    return { ...c, productName: name(c.productCode), activity };
  }

  // ponytail: latest version's name; getVersion per case if names start changing between versions.
  private async productName(tenantId: string) {
    const names = new Map((await this.products.list(tenantId)).map((p) => [p.code, p.name]));
    return (code: string) => names.get(code) ?? code;
  }
}
