import { Decimal } from '../../common/money';
import type { ProviderMode } from '../provider-mode';

export interface BureauInquiry {
  /** Synthetic applicant reference (`SYN-…`) until intake brings identity fields. */
  subjectRef: string;
}

export interface ActiveLoan {
  productType: string;
  outstandingBalance: Decimal;
  monthlyInstallment: Decimal;
}

export type CreditReport =
  | { outcome: 'no-hit'; providerMode: ProviderMode }
  | {
      outcome: 'hit';
      providerMode: ProviderMode;
      /** Whole number 300–850; null when the file is too thin to score. */
      score: number | null;
      activeLoans: ActiveLoan[];
      /** Most days past due over the last 24 months; 0 = never late. */
      worstDelinquencyDays: number;
    };

/** A credit bureau as lending sees it (LND-IH-001). Inject this class; the module picks the provider. */
export abstract class CreditBureauClient {
  abstract pull(inquiry: BureauInquiry): Promise<CreditReport>;
}

export function reportProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['report is not an object'];
  const problems: string[] = [];
  if (!['simulated', 'sandbox', 'live'].includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (r.outcome === 'no-hit') return problems;
  if (r.outcome !== 'hit') return [...problems, 'outcome is neither hit nor no-hit'];
  const score = r.score;
  if (
    score !== null &&
    !(Number.isInteger(score) && (score as number) >= 300 && (score as number) <= 850)
  )
    problems.push('score is not null or a whole number from 300 to 850');
  const worst = r.worstDelinquencyDays;
  if (!Number.isInteger(worst) || (worst as number) < 0)
    problems.push('worstDelinquencyDays is not a whole number of at least 0');
  if (!Array.isArray(r.activeLoans)) return [...problems, 'activeLoans is not a list'];
  r.activeLoans.forEach((loan: Record<string, unknown> | null, i: number) => {
    if (typeof loan?.productType !== 'string' || !loan.productType)
      problems.push(`activeLoans[${i}].productType is not a non-empty string`);
    for (const field of ['outstandingBalance', 'monthlyInstallment'])
      if (!isAmount(loan?.[field]))
        problems.push(`activeLoans[${i}].${field} is not a centavo Decimal`);
  });
  return problems;
}

export const isCreditReport = (value: unknown): value is CreditReport =>
  reportProblems(value).length === 0;

const isAmount = (v: unknown) =>
  v instanceof Decimal && v.isFinite() && !v.isNeg() && v.decimalPlaces() <= 2;
