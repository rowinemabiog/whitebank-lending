// In-process domain events between modules (ADR-0001 R2, ADR-0005).
import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { Decimal } from './money';

export interface LoanTerms {
  readonly amount: Decimal;
  readonly tenorMonths: number;
  readonly annualRate: Decimal;
}

// Payloads change by addition only; the proposal that adds a field names it (ADR-0005).
export interface DomainEvents {
  ApplicationSubmitted: {
    readonly applicationId: string;
    readonly productCode: string;
    readonly productVersion: number;
    readonly amount: Decimal;
    readonly tenorMonths: number;
    readonly declaredMonthlyIncome: Decimal;
    readonly applicantReference: string;
    readonly displayName: string;
    readonly birthDate: string; // YYYY-MM-DD
    readonly channel: 'mobile' | 'web' | 'branch' | 'email_file';
    readonly assistedByName?: string;
  };
  ScreeningMatchFound: {
    readonly applicationId: string;
    readonly displayName: string;
    readonly screeningResultId: string;
    readonly listType: 'sanctions' | 'pep' | 'watchlist';
    readonly matches: readonly { readonly listName: string; readonly summary: string }[];
  };
  DecisionMade: {
    readonly applicationId: string;
    readonly decisionRecordId: string;
    readonly outcome: 'approved' | 'referred' | 'declined';
    readonly grade: string | null;
    readonly recommendedTerms: LoanTerms | null;
    readonly reasonCodes: readonly string[]; // borrower-safe codes only
  };
  CaseApproved: {
    readonly applicationId: string;
    readonly approvedTerms: LoanTerms;
  };
  OfferAccepted: {
    readonly applicationId: string;
    readonly offerId: string;
    readonly acceptedTerms: LoanTerms;
  };
  AgreementSigned: { readonly applicationId: string; readonly agreementId: string };
  BookingSubmitted: {
    readonly applicationId: string;
    readonly bookingId: string;
    readonly makerName: string;
  };
  LoanBooked: {
    readonly applicationId: string;
    readonly bookingId: string;
    readonly coreLoanReference: string;
    readonly checkerName: string;
  };
}

export type EventName = keyof DomainEvents;

export interface DomainEvent<N extends EventName> {
  readonly id: string;
  readonly name: N;
  readonly tenantId: string;
  readonly occurredAt: Date;
  readonly payload: DomainEvents[N];
}

// ponytail: at-most-once, in-process; an outbox is the upgrade path (ADR-0005).
@Injectable()
export class EventBus implements OnModuleDestroy {
  // One listener per subscribing module; 15 modules can pass Node's default warning limit of 10.
  private readonly emitter = new EventEmitter().setMaxListeners(0);
  private readonly logger = new Logger('EventBus');

  // Call after the transaction commits. Returns at once; subscribers run on the next tick.
  publish<N extends EventName>(name: N, tenantId: string, payload: DomainEvents[N]): string {
    const event: DomainEvent<N> = {
      id: randomUUID(),
      name,
      tenantId,
      occurredAt: new Date(),
      payload,
    };
    setImmediate(() => this.emitter.emit(name, event));
    return event.id;
  }

  // `subscriber` is a stable label for logs, e.g. `decisioning.screening`.
  on<N extends EventName>(
    name: N,
    subscriber: string,
    handler: (event: DomainEvent<N>) => unknown,
  ): void {
    this.emitter.on(name, (event: DomainEvent<N>) => {
      Promise.resolve()
        .then(() => handler(event))
        // Never the payload or error.message: either can hold personal data.
        .catch((e: unknown) =>
          this.logger.error(
            `event ${event.id} ${event.name} failed in ${subscriber}: ${e instanceof Error ? e.name : typeof e}`,
          ),
        );
    });
  }

  onModuleDestroy(): void {
    this.emitter.removeAllListeners();
  }
}

@Global()
@Module({ providers: [EventBus], exports: [EventBus] })
export class EventsModule {}
