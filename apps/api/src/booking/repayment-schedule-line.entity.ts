import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Decimal, numericTransformer } from '../common/money';
import { Booking } from './booking.entity';

const money = {
  type: 'numeric',
  precision: 18,
  scale: 2,
  transformer: numericTransformer,
} as const;

// Core's schedule as returned at booking: a read-only snapshot, never a system of record (ADR-0003 R1).
@Entity('repayment_schedule_lines')
export class RepaymentScheduleLine {
  @PrimaryColumn({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @PrimaryColumn({ name: 'booking_id', type: 'uuid' })
  bookingId!: string;

  @ManyToOne(() => Booking)
  @JoinColumn({ name: 'booking_id' })
  booking?: Booking;

  @PrimaryColumn({ type: 'int' })
  number!: number;

  @Column({ name: 'due_date', type: 'date' })
  dueDate!: string;

  @Column(money)
  principal!: Decimal;

  @Column(money)
  interest!: Decimal;

  @Column(money)
  total!: Decimal;
}
