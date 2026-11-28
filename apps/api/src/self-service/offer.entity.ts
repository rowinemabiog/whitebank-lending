import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Decimal, numericTransformer } from '../common/money';
import type { ProviderMode } from '../integration-hub';

const money = {
  type: 'numeric',
  precision: 18,
  scale: 2,
  transformer: numericTransformer,
} as const;
const nullableMoney = { ...money, nullable: true } as const;

export type AcceptanceChannel = 'mobile' | 'web';

// Figures are a snapshot of what was disclosed, never a system of record (ADR-0003 R1).
@Entity('offers')
@Unique('UQ_offers_tenant_application', ['tenantId', 'applicationId'])
@Check('CHK_offers_tenor', `tenor_months >= 1`)
@Check('CHK_offers_provider_mode', `provider_mode IN ('simulated','sandbox','live')`)
@Check('CHK_offers_acceptance_channel', `acceptance_channel IN ('mobile','web')`)
@Check(
  'CHK_offers_figures',
  `(provider_mode IS NULL AND installment IS NULL AND total_interest IS NULL AND total_repayable IS NULL AND eir IS NULL) OR (provider_mode IS NOT NULL AND installment IS NOT NULL AND total_interest IS NOT NULL AND total_repayable IS NOT NULL AND eir IS NOT NULL)`,
)
@Check(
  'CHK_offers_acceptance',
  `(accepted_at IS NULL AND acceptance_channel IS NULL AND accepted_disclosure_version IS NULL) OR (accepted_at IS NOT NULL AND acceptance_channel IS NOT NULL AND accepted_disclosure_version IS NOT NULL AND installment IS NOT NULL)`,
)
export class Offer {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  @Column({ name: 'customer_ref', type: 'text' })
  customerRef!: string;

  @Column({ name: 'product_code', type: 'text' })
  productCode!: string;

  @Column({ name: 'product_version', type: 'int' })
  productVersion!: number;

  @Column({ name: 'core_product_code', type: 'text' })
  coreProductCode!: string;

  @Column(money)
  amount!: Decimal;

  @Column({ name: 'tenor_months', type: 'int' })
  tenorMonths!: number;

  @Column({
    name: 'annual_rate',
    type: 'numeric',
    precision: 9,
    scale: 6,
    transformer: numericTransformer,
  })
  annualRate!: Decimal;

  @Column(money)
  fee!: Decimal;

  @Column({ name: 'provider_mode', type: 'text', nullable: true })
  providerMode!: ProviderMode | null;

  @Column(nullableMoney)
  installment!: Decimal | null;

  @Column({ name: 'total_interest', ...nullableMoney })
  totalInterest!: Decimal | null;

  @Column({ name: 'total_repayable', ...nullableMoney })
  totalRepayable!: Decimal | null;

  @Column({ ...nullableMoney, precision: 9 })
  eir!: Decimal | null;

  @Column({ name: 'disclosure_version', type: 'text' })
  disclosureVersion!: string;

  @CreateDateColumn({ name: 'offered_at', type: 'timestamptz' })
  offeredAt!: Date;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt!: Date | null;

  @Column({ name: 'acceptance_channel', type: 'text', nullable: true })
  acceptanceChannel!: AcceptanceChannel | null;

  @Column({ name: 'accepted_disclosure_version', type: 'text', nullable: true })
  acceptedDisclosureVersion!: string | null;
}
