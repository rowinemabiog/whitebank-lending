import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { ProviderMode } from '../integration-hub';

@Entity('bookings')
@Unique('UQ_bookings_tenant_application', ['tenantId', 'applicationId'])
@Check('CHK_bookings_idempotency_key', `idempotency_key ~ '^[A-Za-z0-9_-]{1,64}$'`)
@Check('CHK_bookings_provider_mode', `provider_mode IN ('simulated','sandbox','live')`)
@Check(
  'CHK_bookings_booked',
  `(booked_at IS NULL AND checker_user_id IS NULL AND checker_name IS NULL AND core_loan_reference IS NULL AND disbursement_reference IS NULL AND provider_mode IS NULL) OR (booked_at IS NOT NULL AND checker_user_id IS NOT NULL AND checker_name IS NOT NULL AND core_loan_reference IS NOT NULL AND disbursement_reference IS NOT NULL AND provider_mode IS NOT NULL)`,
)
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'idempotency_key', type: 'text' })
  idempotencyKey!: string;

  @Column({ name: 'maker_user_id', type: 'uuid' })
  makerUserId!: string;

  @Column({ name: 'maker_name', type: 'text' })
  makerName!: string;

  @Column({ name: 'submitted_at', type: 'timestamptz', default: () => 'now()' })
  submittedAt!: Date;

  @Column({ name: 'checker_user_id', type: 'uuid', nullable: true })
  checkerUserId!: string | null;

  @Column({ name: 'checker_name', type: 'text', nullable: true })
  checkerName!: string | null;

  @Column({ name: 'core_loan_reference', type: 'text', nullable: true })
  coreLoanReference!: string | null;

  @Column({ name: 'disbursement_reference', type: 'text', nullable: true })
  disbursementReference!: string | null;

  @Column({ name: 'provider_mode', type: 'text', nullable: true })
  providerMode!: ProviderMode | null;

  @Column({ name: 'booked_at', type: 'timestamptz', nullable: true })
  bookedAt!: Date | null;
}
