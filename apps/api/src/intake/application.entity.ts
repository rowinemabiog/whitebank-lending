import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Decimal, numericTransformer } from '../common/money';
import type { KycStatus, ProviderMode } from '../integration-hub';

const money = {
  type: 'numeric',
  precision: 18,
  scale: 2,
  transformer: numericTransformer,
} as const;

const CHANNEL_CHECK = `channel IN ('mobile','web','branch','email_file')`;

export type ApplicationChannel = 'mobile' | 'web' | 'branch' | 'email_file';

export const CORE_FIELDS = ['fullName', 'birthDate', 'disbursementAccountRef'] as const;
export type CoreField = (typeof CORE_FIELDS)[number];

@Entity('applications')
@Unique('UQ_applications_id_tenant', ['id', 'tenantId'])
@Check('CHK_applications_channel', CHANNEL_CHECK)
@Check('CHK_applications_amounts', `amount > 0 AND declared_monthly_income > 0`)
@Check('CHK_applications_tenor', `tenor_months >= 1`)
@Check('CHK_applications_core_kyc_status', `core_kyc_status IN ('verified','expired','none')`)
@Check(
  'CHK_applications_core_provider_mode',
  `core_provider_mode IN ('simulated','sandbox','live')`,
)
@Check(
  'CHK_applications_fields_from_core',
  `fields_from_core <@ ARRAY['fullName','birthDate','disbursementAccountRef']::text[]`,
)
@Check(
  'CHK_applications_core_link',
  `(core_customer_id IS NULL) = (core_kyc_status IS NULL) AND (core_customer_id IS NULL) = (core_provider_mode IS NULL) AND (core_customer_id IS NOT NULL OR fields_from_core = '{}')`,
)
@Check('CHK_applications_purpose', `purpose IS NULL OR char_length(purpose) BETWEEN 1 AND 200`)
@Check(
  'CHK_applications_assisted_by',
  `(assisted_by_user_id IS NULL) = (assisted_by_name IS NULL) AND (assisted_by_user_id IS NULL OR channel = 'branch')`,
)
export class Application {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'customer_ref', type: 'text' })
  customerRef!: string;

  @Column({ name: 'product_code', type: 'text' })
  productCode!: string;

  @Column({ name: 'product_version', type: 'int' })
  productVersion!: number;

  @Column(money)
  amount!: Decimal;

  @Column({ name: 'tenor_months', type: 'int' })
  tenorMonths!: number;

  @Column({ name: 'declared_monthly_income', ...money })
  declaredMonthlyIncome!: Decimal;

  @Column({ name: 'full_name', type: 'text' })
  fullName!: string;

  @Column({ name: 'birth_date', type: 'date' })
  birthDate!: string;

  @Column({ name: 'disbursement_account_ref', type: 'text' })
  disbursementAccountRef!: string;

  @Column({ type: 'text' })
  channel!: ApplicationChannel;

  @Column({ name: 'core_customer_id', type: 'text', nullable: true })
  coreCustomerId!: string | null;

  @Column({ name: 'core_kyc_status', type: 'text', nullable: true })
  coreKycStatus!: KycStatus | null;

  @Column({ name: 'core_provider_mode', type: 'text', nullable: true })
  coreProviderMode!: ProviderMode | null;

  @Column({ name: 'fields_from_core', type: 'text', array: true, default: () => "'{}'" })
  fieldsFromCore!: CoreField[];

  @Column({ type: 'text', nullable: true })
  purpose!: string | null;

  @Column({ name: 'assisted_by_user_id', type: 'uuid', nullable: true })
  assistedByUserId!: string | null;

  @Column({ name: 'assisted_by_name', type: 'text', nullable: true })
  assistedByName!: string | null;

  @OneToMany(() => ConsentRecord, (consent) => consent.application)
  consents?: ConsentRecord[];

  @CreateDateColumn({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt!: Date;
}

@Entity('consent_records')
@Unique('UQ_consent_records_application_type', ['applicationId', 'type'])
@Check('CHK_consent_records_type', `type IN ('credit_check','data_processing','terms')`)
@Check('CHK_consent_records_channel', CHANNEL_CHECK)
export class ConsentRecord {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId!: string;

  // Composite, so a consent can only belong to an application of its own tenant (ADR-0002 R1).
  @ManyToOne(() => Application, (application) => application.consents, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'application_id', referencedColumnName: 'id' },
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
  ])
  application?: Application;

  @Column({ name: 'customer_ref', type: 'text' })
  customerRef!: string;

  @Column({ type: 'text' })
  type!: string;

  @Column({ name: 'terms_version', type: 'text' })
  termsVersion!: string;

  @Column({ type: 'text' })
  channel!: ApplicationChannel;

  @CreateDateColumn({ name: 'recorded_at', type: 'timestamptz' })
  recordedAt!: Date;
}
