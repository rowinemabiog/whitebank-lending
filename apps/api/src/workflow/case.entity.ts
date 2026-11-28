import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { DomainEvents } from '../common/events';
import { Decimal, numericTransformer } from '../common/money';

export const CASE_STAGES = [
  'submitted',
  'review',
  'offer',
  'declined',
  'documentation',
  'booking',
  'pending_checker',
  'disbursed',
] as const;
export type CaseStage = (typeof CASE_STAGES)[number];
export const CLOSED_STAGES: readonly CaseStage[] = ['declined', 'disbursed'];

export type CaseChannel = DomainEvents['ApplicationSubmitted']['channel'];

const STAGE_LIST = CASE_STAGES.map((s) => `'${s}'`).join(',');

@Entity('cases')
@Unique('UQ_cases_tenant_application', ['tenantId', 'applicationId'])
@Unique('UQ_cases_id_tenant', ['id', 'tenantId'])
@Index('IDX_cases_tenant_submitted', ['tenantId', 'submittedAt'])
@Check('CHK_cases_channel', `channel IN ('mobile','web','branch','email_file')`)
@Check('CHK_cases_stage', `stage IN (${STAGE_LIST})`)
export class Case {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'display_name', type: 'text' })
  displayName!: string;

  @Column({ name: 'product_code', type: 'text' })
  productCode!: string;

  @Column({ name: 'product_version', type: 'int' })
  productVersion!: number;

  @Column({ type: 'numeric', precision: 18, scale: 2, transformer: numericTransformer })
  amount!: Decimal;

  @Column({ name: 'tenor_months', type: 'int' })
  tenorMonths!: number;

  @Column({ type: 'text' })
  channel!: CaseChannel;

  @Column({ type: 'text' })
  stage!: CaseStage;

  @Column({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}

@Entity('case_activity')
@Index('IDX_case_activity_case_occurred', ['caseId', 'occurredAt'])
@Check('CHK_case_activity_stage_before', `stage_before IS NULL OR stage_before IN (${STAGE_LIST})`)
@Check('CHK_case_activity_stage_after', `stage_after IN (${STAGE_LIST})`)
export class CaseActivity {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'case_id', type: 'uuid' })
  caseId!: string;

  @Column({ type: 'text' })
  actor!: string;

  @Column({ type: 'text' })
  action!: string;

  @Column({ name: 'occurred_at', type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ name: 'stage_before', type: 'text', nullable: true })
  stageBefore!: CaseStage | null;

  @Column({ name: 'stage_after', type: 'text' })
  stageAfter!: CaseStage;

  @Column({ name: 'event_id', type: 'uuid', nullable: true })
  eventId!: string | null;

  @ManyToOne(() => Case, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'case_id', referencedColumnName: 'id' },
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
  ])
  case?: Case;
}
