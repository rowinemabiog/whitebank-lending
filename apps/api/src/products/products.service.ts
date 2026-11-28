import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Decimal } from '../common/money';
import { LoanProduct } from './loan-product.entity';

export const RISK_GRADES = ['A', 'B', 'C', 'D', 'E'] as const;
export type RiskGrade = (typeof RISK_GRADES)[number];

/** One immutable, published product version (LND-PC-001, LND-PC-002). Rates are nominal percent a year. */
export interface ProductTerms {
  code: string;
  version: number;
  name: string;
  coreProductCode: string;
  minAmount: Decimal;
  maxAmount: Decimal;
  minTenorMonths: number;
  maxTenorMonths: number;
  fee: Decimal;
  autoApprovalLimit: Decimal;
  automation: 'off' | 'shadow' | 'live';
  rates: { grade: RiskGrade; annualRate: Decimal }[];
}

const toTerms = (p: LoanProduct): ProductTerms => ({
  code: p.code,
  version: p.version,
  name: p.name,
  coreProductCode: p.coreProductCode,
  minAmount: p.minAmount,
  maxAmount: p.maxAmount,
  minTenorMonths: p.minTenorMonths,
  maxTenorMonths: p.maxTenorMonths,
  fee: p.fee,
  autoApprovalLimit: p.autoApprovalLimit,
  automation: p.automation,
  rates: (p.rates ?? [])
    .map(({ grade, annualRate }) => ({ grade: grade as RiskGrade, annualRate }))
    .sort((a, b) => a.grade.localeCompare(b.grade)),
});

@Injectable()
export class ProductsService {
  constructor(@InjectRepository(LoanProduct) private readonly products: Repository<LoanProduct>) {}

  /** The latest version of each of the tenant's products, by code. */
  async list(tenantId: string): Promise<ProductTerms[]> {
    // ponytail: loads every version and keeps the first per code; DISTINCT ON when versions pile up.
    const rows = await this.products.find({
      where: { tenantId },
      relations: { rates: true },
      order: { code: 'ASC', version: 'DESC' },
    });
    return rows.filter((row, i) => row.code !== rows[i - 1]?.code).map(toTerms);
  }

  /** The tenant's highest version of `code`, or null. */
  async getPublished(tenantId: string, code: string): Promise<ProductTerms | null> {
    const row = await this.products.findOne({
      where: { tenantId, code },
      relations: { rates: true },
      order: { version: 'DESC' },
    });
    return row && toTerms(row);
  }

  /** Exactly `version` of the tenant's `code`, for applications pinned to it (LND-PC-006), or null. */
  async getVersion(tenantId: string, code: string, version: number): Promise<ProductTerms | null> {
    const row = await this.products.findOne({
      where: { tenantId, code, version },
      relations: { rates: true },
    });
    return row && toTerms(row);
  }
}
