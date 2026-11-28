import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('bookings')
@Unique('UQ_bookings_tenant_application', ['tenantId', 'applicationId'])
@Check('CHK_bookings_idempotency_key', `idempotency_key ~ '^[A-Za-z0-9_-]{1,64}$'`)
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
}
