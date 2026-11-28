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

const money = {
  type: 'numeric',
  precision: 18,
  scale: 2,
  transformer: numericTransformer,
} as const;

const CHANNEL_CHECK = `channel IN ('mobile','web','branch','email_file')`;

export type ApplicationChannel = 'mobile' | 'web' | 'branch' | 'email_file';

@Entity('applications')
@Unique('UQ_applications_id_tenant', ['id', 'tenantId'])
@Check('CHK_applications_channel', CHANNEL_CHECK)
@Check('CHK_applications_amounts', `amount > 0 AND declared_monthly_income > 0`)
@Check('CHK_applications_tenor', `tenor_months >= 1`)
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
