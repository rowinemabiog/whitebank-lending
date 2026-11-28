import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { EventBus } from '../common/events';
import { formatAmount } from '../common/money';
import { DecisionsService } from '../decisioning';
import { DocumentsService } from '../documents';
import { IntakeService } from '../intake';
import type { StaffPrincipal } from '../platform';
import { OffersService } from '../self-service';
import { CasesService } from '../workflow';
import { Booking } from './booking.entity';

export interface ChecklistItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface Checklist {
  applicationId: string;
  ready: boolean;
  items: ChecklistItem[];
  booking: Booking | null;
}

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
  ) {}

  ready(tenantId: string) {
    return this.cases.inStage(tenantId, 'booking');
  }

  async pending(tenantId: string) {
    const cases = await this.cases.inStage(tenantId, 'pending_checker');
    if (!cases.length) return [];
    const bookings = await this.db.getRepository(Booking).find({
      where: { tenantId, applicationId: In(cases.map((c) => c.applicationId)) },
      order: { submittedAt: 'DESC' },
    });
    const byApp = new Map(cases.map((c) => [c.applicationId, c]));
    return bookings.map((b) => ({ booking: b, case: byApp.get(b.applicationId)! }));
  }

  async checklist(tenantId: string, applicationId: string): Promise<Checklist | null> {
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
    return { applicationId, ready: items.every((i) => i.passed), items, booking };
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
    this.bus.publish('BookingSubmitted', tenantId, { applicationId, bookingId: booking.id });
    return { booking, created: true };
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
