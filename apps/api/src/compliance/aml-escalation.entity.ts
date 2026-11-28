import { Check, Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { DomainEvents } from '../common/events';

type Screening = DomainEvents['ScreeningMatchFound'];
export type AmlListType = Screening['listType'];
export type AmlMatch = Screening['matches'][number];

export const AML_ESCALATION_STATUSES = ['open', 'exported'] as const;
export type AmlEscalationStatus = (typeof AML_ESCALATION_STATUSES)[number];

@Entity('aml_escalations')
@Unique('UQ_aml_escalations_tenant_screening', ['tenantId', 'screeningResultId'])
@Index('IDX_aml_escalations_tenant_opened', ['tenantId', 'openedAt'])
@Check('CHK_aml_escalations_list_type', `list_type IN ('sanctions','pep','watchlist')`)
@Check('CHK_aml_escalations_status', `status IN ('open','exported')`)
@Check(
  'CHK_aml_escalations_review',
  `(status = 'open') = (reviewed_at IS NULL AND reviewed_by IS NULL AND reviewed_by_user_id IS NULL)`,
)
export class AmlEscalation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'screening_result_id', type: 'uuid' })
  screeningResultId!: string;

  @Column({ name: 'display_name', type: 'text' })
  displayName!: string;

  @Column({ name: 'list_type', type: 'text' })
  listType!: AmlListType;

  @Column({ type: 'jsonb' })
  matches!: AmlMatch[];

  @Column({ type: 'text' })
  status!: AmlEscalationStatus;

  @Column({ name: 'opened_at', type: 'timestamptz' })
  openedAt!: Date;

  @Column({ name: 'reviewed_by_user_id', type: 'uuid', nullable: true })
  reviewedByUserId!: string | null;

  @Column({ name: 'reviewed_by', type: 'text', nullable: true })
  reviewedBy!: string | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt!: Date | null;
}
