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
  'approval',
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
@Check(
  'CHK_cases_offered_terms',
  `(offered_amount IS NULL) = (offered_tenor_months IS NULL) AND (offered_tenor_months IS NULL OR offered_tenor_months >= 1)`,
)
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

  @Column({
    name: 'offered_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  offeredAmount!: Decimal | null;

  @Column({ name: 'offered_tenor_months', type: 'int', nullable: true })
  offeredTenorMonths!: number | null;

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

export const RECOMMENDATION_DECISIONS = ['approve', 'counter', 'decline'] as const;
export type RecommendationDecision = (typeof RECOMMENDATION_DECISIONS)[number];

export const REASON_CODES = {
  VERIFIED_INCOME: 'Verified income supports a higher amount',
  DEPOSIT_RELATIONSHIP: 'Strong deposit relationship with the bank',
  ADDITIONAL_DOCUMENTS: 'Additional documents reduce risk',
  COLLATERAL_OR_GUARANTOR: 'Collateral or guarantor offered',
  POLICY_EXCEPTION: 'Policy exception approved by credit policy',
  HIGHER_RISK: 'Risk higher than score suggests',
} as const;
export type ReasonCode = keyof typeof REASON_CODES;
export const APPROVAL_ACTIONS = ['approve', 'return', 'decline'] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];
export const REASON_CODE_KEYS = Object.keys(REASON_CODES) as ReasonCode[];

const list = (values: readonly string[]) => values.map((v) => `'${v}'`).join(',');

@Entity('case_recommendations')
@Index('IDX_case_recommendations_tenant_case_created', ['tenantId', 'caseId', 'createdAt'])
@Check('CHK_case_recommendations_decision', `decision IN (${list(RECOMMENDATION_DECISIONS)})`)
@Check(
  'CHK_case_recommendations_reason_code',
  `reason_code IS NULL OR reason_code IN (${list(REASON_CODE_KEYS)})`,
)
@Check(
  'CHK_case_recommendations_terms',
  `(amount IS NULL) = (decision = 'decline') AND (tenor_months IS NULL) = (decision = 'decline')`,
)
@Check('CHK_case_recommendations_ai_terms', `(ai_amount IS NULL) = (ai_tenor_months IS NULL)`)
@Check(
  'CHK_case_recommendations_approval_action',
  `approval_action IS NULL OR approval_action IN (${list(APPROVAL_ACTIONS)})`,
)
@Check(
  'CHK_case_recommendations_decided',
  `(approval_action IS NULL) = (decided_by_user_id IS NULL) AND (approval_action IS NULL) = (decided_by_name IS NULL) AND (approval_action IS NULL) = (decided_at IS NULL)`,
)
export class CaseRecommendation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'case_id', type: 'uuid' })
  caseId!: string;

  @Column({ type: 'text' })
  decision!: RecommendationDecision;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  amount!: Decimal | null;

  @Column({ name: 'tenor_months', type: 'int', nullable: true })
  tenorMonths!: number | null;

  @Column({ name: 'reason_code', type: 'text', nullable: true })
  reasonCode!: ReasonCode | null;

  @Column({ type: 'text' })
  rationale!: string;

  @Column({ type: 'boolean' })
  override!: boolean;

  @Column({
    name: 'ai_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  aiAmount!: Decimal | null;

  @Column({ name: 'ai_tenor_months', type: 'int', nullable: true })
  aiTenorMonths!: number | null;

  @Column({ name: 'recommended_by_user_id', type: 'uuid' })
  recommendedByUserId!: string;

  @Column({ name: 'recommended_by_name', type: 'text' })
  recommendedByName!: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'approval_action', type: 'text', nullable: true })
  approvalAction!: ApprovalAction | null;

  @Column({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId!: string | null;

  @Column({ name: 'decided_by_name', type: 'text', nullable: true })
  decidedByName!: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt!: Date | null;

  @ManyToOne(() => Case, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'case_id', referencedColumnName: 'id' },
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
  ])
  case?: Case;
}

export const DOCUMENT_TYPES = ['bank_statements'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const DOCUMENT_REQUEST_STATUSES = ['open', 'fulfilled'] as const;
export type DocumentRequestStatus = (typeof DOCUMENT_REQUEST_STATUSES)[number];

@Entity('case_document_requests')
@Index('UQ_case_document_requests_open', ['tenantId', 'caseId'], {
  unique: true,
  where: `status = 'open'`,
})
@Check('CHK_case_document_requests_type', `document_type IN (${list(DOCUMENT_TYPES)})`)
@Check('CHK_case_document_requests_status', `status IN (${list(DOCUMENT_REQUEST_STATUSES)})`)
@Check('CHK_case_document_requests_fulfilled', `(fulfilled_at IS NULL) = (status = 'open')`)
export class CaseDocumentRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'case_id', type: 'uuid' })
  caseId!: string;

  @Column({ name: 'document_type', type: 'text' })
  documentType!: DocumentType;

  @Column({ type: 'text' })
  status!: DocumentRequestStatus;

  @Column({ name: 'requested_by_user_id', type: 'uuid' })
  requestedByUserId!: string;

  @Column({ name: 'requested_by_name', type: 'text' })
  requestedByName!: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'fulfilled_at', type: 'timestamptz', nullable: true })
  fulfilledAt!: Date | null;

  @ManyToOne(() => Case, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'case_id', referencedColumnName: 'id' },
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
  ])
  case?: Case;
}
