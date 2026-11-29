import { Decimal } from '../../common/money';
import type { ProviderMode } from '../provider-mode';

export interface StatementFile {
  fileName: string;
  contentType: string;
  content: Buffer;
}

export interface StatementInquiry {
  /** Synthetic applicant reference (`SYN-…`) until intake brings identity fields. */
  applicantRef: string;
  /** At least one; the caller validates the uploads. */
  statements: StatementFile[];
}

export interface RecurringObligation {
  description: string;
  monthlyAmount: Decimal;
}

export type StatementAnalysis =
  | { outcome: 'no-analysis'; providerMode: ProviderMode }
  | {
      outcome: 'analysed';
      providerMode: ProviderMode;
      averageMonthlySalaryCredit: Decimal;
      /** Whole months of statements analysed, at least 1. */
      monthsCovered: number;
      /** From 0 to `monthsCovered`. */
      monthsWithSalaryCredit: number;
      recurringObligations: RecurringObligation[];
      /** Negative when the account was overdrawn on average. */
      averageDailyBalance: Decimal;
      /** Returned or bounced items in the period. */
      returnedItems: number;
    };

/** Bank statement analysis as lending sees it (LND-DOC-007, LND-IH-001). Inject this class; the module picks the provider. */
export abstract class StatementAnalysisClient {
  abstract analyse(inquiry: StatementInquiry): Promise<StatementAnalysis>;
}

const isCentavos = (v: unknown): v is Decimal =>
  v instanceof Decimal && v.isFinite() && v.decimalPlaces() <= 2;
const isWhole = (v: unknown, min: number, max = Infinity) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export function reportProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['result is not an object'];
  const problems: string[] = [];
  if (!['simulated', 'sandbox', 'live'].includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (r.outcome === 'no-analysis') return problems;
  if (r.outcome !== 'analysed') return [...problems, 'outcome is neither analysed nor no-analysis'];
  const salary = r.averageMonthlySalaryCredit;
  if (!(isCentavos(salary) && salary.gte(0)))
    problems.push('averageMonthlySalaryCredit is not a centavo Decimal of at least 0');
  if (!isWhole(r.monthsCovered, 1))
    problems.push('monthsCovered is not a whole number of at least 1');
  if (!isWhole(r.monthsWithSalaryCredit, 0, (r.monthsCovered as number) ?? 0))
    problems.push('monthsWithSalaryCredit is not a whole number from 0 to monthsCovered');
  if (!Array.isArray(r.recurringObligations)) problems.push('recurringObligations is not a list');
  else
    r.recurringObligations.forEach((o: Record<string, unknown> | null, i: number) => {
      if (typeof o?.description !== 'string' || !o.description)
        problems.push(`recurringObligations[${i}].description is not a non-empty string`);
      if (!(isCentavos(o?.monthlyAmount) && o.monthlyAmount.gt(0)))
        problems.push(`recurringObligations[${i}].monthlyAmount is not a centavo Decimal above 0`);
    });
  if (!isCentavos(r.averageDailyBalance))
    problems.push('averageDailyBalance is not a centavo Decimal');
  if (!isWhole(r.returnedItems, 0))
    problems.push('returnedItems is not a whole number of at least 0');
  return problems;
}

export const isStatementAnalysis = (value: unknown): value is StatementAnalysis =>
  reportProblems(value).length === 0;
