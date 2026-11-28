import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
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

@Entity('loan_products')
@Unique('UQ_loan_products_tenant_code_version', ['tenantId', 'code', 'version'])
@Unique('UQ_loan_products_id_tenant', ['id', 'tenantId'])
@Check('CHK_loan_products_automation', `automation IN ('off','shadow','live')`)
@Check('CHK_loan_products_amounts', `min_amount > 0 AND min_amount <= max_amount`)
@Check(
  'CHK_loan_products_tenors',
  `min_tenor_months >= 1 AND min_tenor_months <= max_tenor_months AND max_tenor_months <= 360`,
)
@Check('CHK_loan_products_fee_limit', `fee >= 0 AND auto_approval_limit >= 0`)
export class LoanProduct {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'text' })
  code!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'text' })
  name!: string;

  @Column({ name: 'core_product_code', type: 'text' })
  coreProductCode!: string;

  @Column({ name: 'min_amount', ...money })
  minAmount!: Decimal;

  @Column({ name: 'max_amount', ...money })
  maxAmount!: Decimal;

  @Column({ name: 'min_tenor_months', type: 'int' })
  minTenorMonths!: number;

  @Column({ name: 'max_tenor_months', type: 'int' })
  maxTenorMonths!: number;

  @Column(money)
  fee!: Decimal;

  @Column({ name: 'auto_approval_limit', ...money })
  autoApprovalLimit!: Decimal;

  @Column({ type: 'text' })
  automation!: 'off' | 'shadow' | 'live';

  @OneToMany(() => LoanProductRate, (rate) => rate.product)
  rates?: LoanProductRate[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

@Entity('loan_product_rates')
@Check('CHK_loan_product_rates_grade', `grade IN ('A','B','C','D','E')`)
@Check('CHK_loan_product_rates_rate', `annual_rate >= 0`)
export class LoanProductRate {
  @PrimaryColumn({ name: 'product_id', type: 'uuid' })
  productId!: string;

  @PrimaryColumn({ type: 'text' })
  grade!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({
    name: 'annual_rate',
    type: 'numeric',
    precision: 9,
    scale: 6,
    transformer: numericTransformer,
  })
  annualRate!: Decimal;

  // Composite, so a rate can only belong to a product of its own tenant (ADR-0002 R1).
  @ManyToOne(() => LoanProduct, (product) => product.rates, { onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'product_id', referencedColumnName: 'id' },
    { name: 'tenant_id', referencedColumnName: 'tenantId' },
  ])
  product?: LoanProduct;
}
