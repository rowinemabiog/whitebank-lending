import { Decimal } from '../../common/money';
import type { ProviderMode } from '../provider-mode';

export interface IncomeInquiry {
  /** Synthetic applicant reference (`SYN-…`) until intake brings identity fields. */
  applicantRef: string;
  /** Above 0; intake validates it. A provider may treat anything else as off-contract. */
  declaredMonthlyIncome: Decimal;
}

export const INCOME_SOURCES = ['payroll', 'employer', 'government-record'] as const;
export type IncomeSource = (typeof INCOME_SOURCES)[number];

export type IncomeVerification =
  | { outcome: 'unverified'; providerMode: ProviderMode }
  | {
      outcome: 'verified';
      providerMode: ProviderMode;
      verifiedMonthlyIncome: Decimal;
      source: IncomeSource;
      employer: string;
      /** Whole months of income history behind the figure, at least 1. */
      monthsOfHistory: number;
    };

/** Income and employment verification as lending sees it (LND-IH-001). Inject this class; the module picks the provider. */
export abstract class IncomeVerificationClient {
  abstract verify(inquiry: IncomeInquiry): Promise<IncomeVerification>;
}

export function reportProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['result is not an object'];
  const problems: string[] = [];
  if (!['simulated', 'sandbox', 'live'].includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (r.outcome === 'unverified') return problems;
  if (r.outcome !== 'verified') return [...problems, 'outcome is neither verified nor unverified'];
  const income = r.verifiedMonthlyIncome;
  if (!(
    income instanceof Decimal &&
    income.isFinite() &&
    income.gt(0) &&
    income.decimalPlaces() <= 2
  ))
    problems.push('verifiedMonthlyIncome is not a centavo Decimal above 0');
  if (!INCOME_SOURCES.includes(r.source as IncomeSource))
    problems.push('source is not payroll, employer or government-record');
  if (typeof r.employer !== 'string' || !r.employer)
    problems.push('employer is not a non-empty string');
  if (!Number.isInteger(r.monthsOfHistory) || (r.monthsOfHistory as number) < 1)
    problems.push('monthsOfHistory is not a whole number of at least 1');
  return problems;
}

export const isIncomeVerification = (value: unknown): value is IncomeVerification =>
  reportProblems(value).length === 0;
