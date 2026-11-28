import { ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { Decimal } from '../../common/money';
import type { ProviderMode } from '../provider-mode';

export type { ProviderMode };

export interface QuoteLine {
  period: number;
  installment: Decimal;
  principal: Decimal;
  interest: Decimal;
  /** What remains after this line; 0.00 on the last. */
  balance: Decimal;
}

export interface Quote {
  providerMode: ProviderMode;
  /** The regular installment; the last line may differ by rounding. */
  installment: Decimal;
  totalInterest: Decimal;
  totalRepayable: Decimal;
  /** Effective interest rate, percent a year, 2 decimals. */
  eir: Decimal;
  schedule: QuoteLine[];
}

/** Core banking as lending sees it (ADR-0003 R1). Inject this class; the module picks the provider. */
export abstract class CoreBankingClient {
  /** `annualRate` is the nominal rate in percent a year (14.40 means 14.40%). */
  abstract quote(
    coreProductCode: string,
    principal: Decimal,
    tenorMonths: number,
    annualRate: Decimal,
  ): Promise<Quote>;
}

export class CoreUnavailable extends ServiceUnavailableException {
  constructor() {
    super('Core banking is unavailable');
  }
}

export class CoreProductNotFound extends UnprocessableEntityException {
  constructor(code: string) {
    super(`Core product ${code} not found`);
  }
}
