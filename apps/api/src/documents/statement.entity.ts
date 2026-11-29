import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { Decimal, numericTransformer } from '../common/money';
import type { ProviderMode } from '../integration-hub';

export const UPLOAD_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

@Entity('application_documents')
@Index('IDX_application_documents_tenant_application', ['tenantId', 'applicationId', 'uploadedAt'])
@Check('CHK_application_documents_type', `document_type IN ('bank_statements')`)
@Check(
  'CHK_application_documents_content_type',
  `content_type IN ('application/pdf','image/jpeg','image/png')`,
)
@Check('CHK_application_documents_size', `size_bytes BETWEEN 1 AND ${MAX_UPLOAD_BYTES}`)
@Check('CHK_application_documents_sha256', `sha256 ~ '^[0-9a-f]{64}$'`)
export class ApplicationDocument {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'request_id', type: 'uuid' })
  requestId!: string;

  @Column({ name: 'document_type', type: 'text' })
  documentType!: 'bank_statements';

  @Column({ type: 'text' })
  name!: string;

  @Column({ name: 'content_type', type: 'text' })
  contentType!: UploadContentType;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes!: number;

  @Column({ type: 'char', length: 64 })
  sha256!: string;

  @Column({ type: 'bytea', select: false })
  content!: Buffer;

  @Column({ name: 'uploaded_at', type: 'timestamptz', default: () => 'now()' })
  uploadedAt!: Date;
}

export const ANALYSIS_OUTCOMES = ['analysed', 'no_analysis', 'unavailable'] as const;
export type AnalysisOutcome = (typeof ANALYSIS_OUTCOMES)[number];

export interface StoredObligation {
  description: string;
  monthlyAmount: string;
}

const money = {
  type: 'numeric',
  precision: 18,
  scale: 2,
  nullable: true,
  transformer: numericTransformer,
} as const;

@Entity('statement_analyses')
@Index('IDX_statement_analyses_tenant_application', ['tenantId', 'applicationId', 'analysedAt'])
@Check('CHK_statement_analyses_outcome', `outcome IN ('analysed','no_analysis','unavailable')`)
@Check(
  'CHK_statement_analyses_mode',
  `(provider_mode IS NULL) = (outcome = 'unavailable') AND (unavailable_reason IS NULL) = (outcome <> 'unavailable')`,
)
@Check(
  'CHK_statement_analyses_figures',
  `(average_monthly_salary_credit IS NULL) = (outcome <> 'analysed') AND (months_covered IS NULL) = (outcome <> 'analysed')`,
)
export class StatementAnalysisRecord {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'request_id', type: 'uuid' })
  requestId!: string;

  @Column({ type: 'text' })
  outcome!: AnalysisOutcome;

  @Column({ name: 'provider_mode', type: 'text', nullable: true })
  providerMode!: ProviderMode | null;

  @Column({ name: 'unavailable_reason', type: 'text', nullable: true })
  unavailableReason!: string | null;

  @Column({ name: 'average_monthly_salary_credit', ...money })
  averageMonthlySalaryCredit!: Decimal | null;

  @Column({ name: 'months_covered', type: 'int', nullable: true })
  monthsCovered!: number | null;

  @Column({ name: 'months_with_salary_credit', type: 'int', nullable: true })
  monthsWithSalaryCredit!: number | null;

  @Column({ name: 'recurring_obligations', type: 'jsonb', nullable: true })
  recurringObligations!: StoredObligation[] | null;

  @Column({ name: 'average_daily_balance', ...money })
  averageDailyBalance!: Decimal | null;

  @Column({ name: 'returned_items', type: 'int', nullable: true })
  returnedItems!: number | null;

  @Column({ name: 'analysed_at', type: 'timestamptz', default: () => 'now()' })
  analysedAt!: Date;
}
