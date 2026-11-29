import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { EventBus } from '../common/events';
import { formatAmount } from '../common/money';
import { DecisionsService } from '../decisioning';
import { DocumentsService } from '../documents';
import { IntakeService } from '../intake';
import { CoreBankingClient } from '../integration-hub';
import type { StaffPrincipal } from '../platform';
import { OffersService } from '../self-service';
import { CasesService } from '../workflow';
import { Booking } from './booking.entity';
import { RepaymentScheduleLine } from './repayment-schedule-line.entity';

export interface ChecklistItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface Checklist {
  applicationId: string;
  displayName: string;
  ready: boolean;
  items: ChecklistItem[];
  booking: Booking | null;
}

export interface BookingResult {
  booking: Booking;
  schedule: RepaymentScheduleLine[];
  created: boolean;
}

// en-CA formats as YYYY-MM-DD.
const manilaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' });

const item = (label: string, passed: boolean, ok: string, fail: string): ChecklistItem => ({
  label,
  passed,
  detail: passed ? ok : fail,
});

@Injectable()
export class BookingsService {
  constructor(
    private readonly db: DataSource,
    private readonly bus: EventBus,
    private readonly intake: IntakeService,
    private readonly offers: OffersService,
    private readonly documents: DocumentsService,
    private readonly decisions: DecisionsService,
    private readonly cases: CasesService,
    private readonly core: CoreBankingClient,
  ) {}

  async ready(tenantId: string) {
    return this.withAcceptedTerms(tenantId, await this.cases.inStage(tenantId, 'booking'));
  }

  async pending(tenantId: string) {
    const cases = await this.withAcceptedTerms(
      tenantId,
      await this.cases.inStage(tenantId, 'pending_checker'),
    );
    if (!cases.length) return [];
    const bookings = await this.db.getRepository(Booking).find({
      where: { tenantId, applicationId: In(cases.map((c) => c.applicationId)) },
      order: { submittedAt: 'DESC' },
    });
    const byApp = new Map(cases.map((c) => [c.applicationId, c]));
    return bookings.map((b) => ({ booking: b, case: byApp.get(b.applicationId)! }));
  }

  private async withAcceptedTerms<C extends { applicationId: string }>(
    tenantId: string,
    cases: C[],
  ) {
    const terms = await this.offers.acceptedTerms(
      tenantId,
      cases.map((c) => c.applicationId),
    );
    return cases.map((c) => ({ ...c, ...terms.get(c.applicationId) }));
  }

  async checklist(tenantId: string, applicationId: string): Promise<Checklist | null> {
    return (await this.inspect(tenantId, applicationId))?.checklist ?? null;
  }

  private async inspect(tenantId: string, applicationId: string) {
    const application = await this.intake.get(tenantId, applicationId);
    if (!application) return null;
    const [offer, docs, decision, booking] = await Promise.all([
      this.offers.get(tenantId, application.customerRef, applicationId),
      this.documents.listForApplication(tenantId, applicationId),
      this.decisions.findByApplication(tenantId, applicationId),
      this.find(tenantId, applicationId),
    ]);
    const accepted = !!offer?.acceptedAt;
    const signed = !!docs.certificate && docs.documents.every((d) => d.verified);
    const items = [
      item(
        'Approvals complete',
        accepted,
        accepted ? `${formatAmount(offer.amount)} / ${offer.tenorMonths} months` : '',
        'No accepted offer',
      ),
      item(
        'Documents signed',
        signed,
        'Agreement, disclosure, promissory note',
        'Signatures outstanding',
      ),
      item(
        'KYC passed',
        decision?.facts.kycOutcome === 'pass',
        'Passed at decision',
        'KYC not passed',
      ),
      item(
        'Disbursement account present',
        !!application.disbursementAccountRef,
        application.disbursementAccountRef,
        'No disbursement account',
      ),
    ];
    const checklist: Checklist = {
      applicationId,
      displayName: application.fullName,
      ready: items.every((i) => i.passed),
      items,
      booking,
    };
    return { application, offer, checklist };
  }

  async submit(
    staff: StaffPrincipal,
    applicationId: string,
    idempotencyKey: string,
  ): Promise<{ booking: Booking; created: boolean } | null> {
    const { tenantId } = staff;
    const checklist = await this.checklist(tenantId, applicationId);
    if (!checklist) return null;
    if (checklist.booking)
      return { booking: replay(checklist.booking, idempotencyKey), created: false };
    if (!checklist.ready)
      throw new UnprocessableEntityException(
        checklist.items.filter((i) => !i.passed).map((i) => i.label),
      );

    const { raw } = await this.db
      .createQueryBuilder()
      .insert()
      .into(Booking)
      .values({
        tenantId,
        applicationId,
        idempotencyKey,
        makerUserId: staff.userId,
        makerName: staff.displayName,
      })
      .orIgnore()
      .returning('id')
      .execute();
    const booking = (await this.find(tenantId, applicationId))!;
    if (!(raw as unknown[]).length)
      return { booking: replay(booking, idempotencyKey), created: false };
    this.bus.publish('BookingSubmitted', tenantId, {
      applicationId,
      bookingId: booking.id,
      makerName: booking.makerName,
    });
    return { booking, created: true };
  }

  async approve(staff: StaffPrincipal, applicationId: string): Promise<BookingResult | null> {
    const { tenantId } = staff;
    const inspected = await this.inspect(tenantId, applicationId);
    if (!inspected) return null;
    const { application, offer, checklist } = inspected;
    const { booking } = checklist;
    if (!booking) throw new ConflictException('This application has no booking to approve');
    if (booking.makerUserId === staff.userId)
      throw new ForbiddenException('You prepared this booking; a different user must approve it');
    if (booking.bookedAt)
      return { booking, schedule: await this.schedule(booking), created: false };
    if (!checklist.ready || !offer)
      throw new UnprocessableEntityException(
        checklist.items.filter((i) => !i.passed).map((i) => i.label),
      );

    const account = await this.core.createLoanAccount({
      idempotencyKey: `${booking.id}-account`,
      borrowerRef: application.customerRef,
      coreProductCode: offer.coreProductCode,
      principal: offer.amount,
      tenorMonths: offer.tenorMonths,
      annualRate: offer.annualRate,
      settlementAccountRef: application.disbursementAccountRef,
      valueDate: manilaDate.format(new Date()),
    });
    const disbursement = await this.core.disburse({
      idempotencyKey: `${booking.id}-disbursement`,
      loanReference: account.loanReference,
      amount: offer.amount,
      toAccountRef: application.disbursementAccountRef,
    });
    const won = await this.db.transaction(async (tx) => {
      const { affected } = await tx
        .createQueryBuilder()
        .update(Booking)
        .set({
          checkerUserId: staff.userId,
          checkerName: staff.displayName,
          coreLoanReference: account.loanReference,
          disbursementReference: disbursement.disbursementReference,
          providerMode: disbursement.providerMode,
          bookedAt: () => 'now()',
        })
        .where('id = :id AND tenant_id = :tenantId AND booked_at IS NULL', {
          id: booking.id,
          tenantId,
        })
        .execute();
      if (affected)
        await tx
          .getRepository(RepaymentScheduleLine)
          .insert(account.schedule.map((l) => ({ ...l, tenantId, bookingId: booking.id })));
      return !!affected;
    });
    const booked = (await this.find(tenantId, applicationId))!;
    const schedule = await this.schedule(booked);
    if (!won) return { booking: booked, schedule, created: false };
    this.bus.publish('LoanBooked', tenantId, {
      applicationId,
      bookingId: booked.id,
      coreLoanReference: booked.coreLoanReference!,
      checkerName: booked.checkerName!,
    });
    return { booking: booked, schedule, created: true };
  }

  /** The booking with its accepted amount, disbursement account and stored schedule; null when there is none. */
  async read(tenantId: string, applicationId: string) {
    const inspected = await this.inspect(tenantId, applicationId);
    const booking = inspected?.checklist.booking;
    if (!booking) return null;
    return {
      booking,
      schedule: await this.schedule(booking),
      amount: inspected.offer!.amount,
      disbursementAccountRef: inspected.application.disbursementAccountRef,
    };
  }

  /** Empty until booked, so unbooked bookings cost no query. */
  async schedule(booking: Booking): Promise<RepaymentScheduleLine[]> {
    if (!booking.bookedAt) return [];
    return this.db.getRepository(RepaymentScheduleLine).find({
      where: { tenantId: booking.tenantId, bookingId: booking.id },
      order: { number: 'ASC' },
    });
  }

  private find(tenantId: string, applicationId: string) {
    return this.db.getRepository(Booking).findOneBy({ tenantId, applicationId });
  }
}

function replay(booking: Booking, idempotencyKey: string): Booking {
  if (booking.idempotencyKey !== idempotencyKey)
    throw new ConflictException('This application was already submitted for booking');
  return booking;
}
