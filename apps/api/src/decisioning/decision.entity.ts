import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { Reason } from '../ai-scoring';
import { Decimal, numericTransformer } from '../common/money';
import type { Checks, Facts, RuleResult, RuleSetParameters, Trigger } from './evaluate';

export const OUTCOMES = ['approved', 'referred', 'declined'] as const;
export type Outcome = (typeof OUTCOMES)[number];
const OUTCOME_LIST = `(${OUTCOMES.map((o) => `'${o}'`).join(',')})`;

@Entity('rule_sets')
@Unique('UQ_rule_sets_tenant_product_version', ['tenantId', 'productCode', 'version'])
@Check('CHK_rule_sets_version', `version >= 1`)
export class RuleSet {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'product_code', type: 'text' })
  productCode!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'jsonb' })
  parameters!: RuleSetParameters;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

/** One automated decision per application. A database trigger refuses UPDATE and DELETE (LND-NFR-011). */
@Entity('decision_records')
@Unique('UQ_decision_records_tenant_application', ['tenantId', 'applicationId'])
@Check('CHK_decision_records_outcome', `outcome IN ${OUTCOME_LIST}`)
@Check(
  'CHK_decision_records_rules_outcome',
  `rules_outcome IS NULL OR rules_outcome IN ${OUTCOME_LIST}`,
)
@Check(
  'CHK_decision_records_recommended_terms',
  `(recommended_amount IS NULL) = (recommended_tenor_months IS NULL) AND (recommended_amount IS NULL) = (recommended_annual_rate IS NULL)`,
)
export class DecisionRecord {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'product_code', type: 'text' })
  productCode!: string;

  @Column({ name: 'product_version', type: 'int' })
  productVersion!: number;

  @Column({ name: 'rule_set_version', type: 'int', nullable: true })
  ruleSetVersion!: number | null;

  @Column({ name: 'model_version', type: 'text', nullable: true })
  modelVersion!: string | null;

  @Column({ type: 'text' })
  outcome!: Outcome;

  @Column({ name: 'rules_outcome', type: 'text', nullable: true })
  rulesOutcome!: Outcome | null;

  @Column({ type: 'int', nullable: true })
  score!: number | null;

  @Column({ type: 'text', nullable: true })
  grade!: string | null;

  @Column({
    name: 'probability_of_default',
    type: 'numeric',
    precision: 6,
    scale: 3,
    nullable: true,
    transformer: numericTransformer,
  })
  probabilityOfDefault!: Decimal | null;

  @Column({ type: 'jsonb' })
  facts!: Facts;

  @Column({ type: 'jsonb' })
  checks!: Checks;

  @Column({ name: 'rule_results', type: 'jsonb' })
  ruleResults!: RuleResult[];

  @Column({ type: 'jsonb' })
  triggers!: Trigger[];

  @Column({ name: 'score_reasons', type: 'jsonb' })
  scoreReasons!: Reason[];

  @Column({ name: 'borrower_reason_codes', type: 'jsonb' })
  borrowerReasonCodes!: string[];

  @Column({
    name: 'recommended_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  recommendedAmount!: Decimal | null;

  @Column({ name: 'recommended_tenor_months', type: 'int', nullable: true })
  recommendedTenorMonths!: number | null;

  @Column({
    name: 'recommended_annual_rate',
    type: 'numeric',
    precision: 9,
    scale: 6,
    nullable: true,
    transformer: numericTransformer,
  })
  recommendedAnnualRate!: Decimal | null;

  @Column({ name: 'decided_at', type: 'timestamptz', default: () => 'now()' })
  decidedAt!: Date;
}
