// Cold-start scorecard (LND-AIS-004). Every number here is SYNTHETIC: expert points, the
// prototype's grade cut-offs and PD formula. Credit-risk sign-off is required before live use;
// any recalibration ships as a new model version.
import { Decimal } from '../common/money';

export const MODEL_VERSION = 'cold-start-v1';

export interface ScoringInput {
  /** Whole number 300–850 when `bureauFile` is `full`; otherwise null. */
  bureauScore: number | null;
  bureauFile: 'full' | 'thin' | 'none';
  /** Monthly debt payments over monthly income, e.g. 0.15. */
  debtToIncome: Decimal;
  requestedAmount: Decimal;
  tenorMonths: number;
  employmentMonths: number;
}

export type Grade = 'A' | 'B' | 'C' | 'D' | 'E';

export const REASONS = {
  STRONG_CREDIT_RECORD: 'Strong record of repaying credit',
  WEAK_CREDIT_RECORD: 'Past repayment record on credit accounts',
  LIMITED_CREDIT_HISTORY: 'Limited credit history',
  NO_CREDIT_HISTORY: 'No credit history found',
  LOW_DEBT_TO_INCOME: 'Existing debt payments are low compared with income',
  HIGH_DEBT_TO_INCOME: 'Existing debt payments are high compared with income',
  STABLE_EMPLOYMENT: 'Stable employment',
  SHORT_EMPLOYMENT: 'Short time in current job',
  SHORT_TENOR: 'Short repayment term',
  LONG_TENOR: 'Long repayment term',
} as const;

export type ReasonCode = keyof typeof REASONS;

export interface Reason {
  code: ReasonCode;
  direction: 'positive' | 'negative';
  staffText: string;
  borrowerText: string;
}

export interface ScoreResult {
  score: number;
  grade: Grade;
  /** Fraction, 3 decimals: 0.018 = 1.8 %. */
  probabilityOfDefault: Decimal;
  recommended: { amount: Decimal; tenorMonths: number } | null;
  reasons: Reason[];
  modelVersion: typeof MODEL_VERSION;
}

interface Contribution {
  points: number;
  code?: ReasonCode;
  staffText?: string;
}

const pct = (ratio: Decimal) =>
  `${ratio.mul(100).toDecimalPlaces(1, Decimal.ROUND_DOWN).toString()}%`;

function bureau({ bureauScore, bureauFile }: ScoringInput): Contribution {
  if (bureauFile === 'thin')
    return {
      points: -60,
      code: 'LIMITED_CREDIT_HISTORY',
      staffText: 'Thin bureau file: too little history to score',
    };
  if (bureauFile === 'none')
    return { points: -80, code: 'NO_CREDIT_HISTORY', staffText: 'No bureau record found' };
  const points = Math.round(((bureauScore as number) - 650) * 0.4);
  const code = points > 0 ? 'STRONG_CREDIT_RECORD' : 'WEAK_CREDIT_RECORD';
  return { points, code, staffText: `Bureau score ${bureauScore}` };
}

function debtToIncome({ debtToIncome: dti }: ScoringInput): Contribution {
  const points = dti.lt('0.20')
    ? 40
    : dti.lt('0.30')
      ? 20
      : dti.lt('0.40')
        ? 0
        : dti.lt('0.50')
          ? -40
          : -80;
  const code = points > 0 ? 'LOW_DEBT_TO_INCOME' : 'HIGH_DEBT_TO_INCOME';
  return { points, code, staffText: `Debt-to-income ${pct(dti)}` };
}

function employment({ employmentMonths: m }: ScoringInput): Contribution {
  const points = m >= 60 ? 30 : m >= 24 ? 20 : m >= 12 ? 0 : -20;
  const code = points > 0 ? 'STABLE_EMPLOYMENT' : 'SHORT_EMPLOYMENT';
  return { points, code, staffText: `Employed ${m} months in current job` };
}

function tenor({ tenorMonths: t }: ScoringInput): Contribution {
  const points = t <= 12 ? 10 : t <= 24 ? 0 : t <= 36 ? -10 : -20;
  const code = points > 0 ? 'SHORT_TENOR' : 'LONG_TENOR';
  return { points, code, staffText: `Tenor ${t} months` };
}

const FACTS_IN_TIE_ORDER = [bureau, debtToIncome, employment, tenor];

const gradeOf = (s: number): Grade =>
  s >= 740 ? 'A' : s >= 700 ? 'B' : s >= 600 ? 'C' : s >= 560 ? 'D' : 'E';

const AMOUNT_FACTOR: Partial<Record<Grade, string>> = { A: '1', B: '0.8', C: '0.5' };

export function scoreColdStart(input: ScoringInput): ScoreResult {
  const contributions = FACTS_IN_TIE_ORDER.map((fact) => fact(input));
  const raw = contributions.reduce((sum, c) => sum + c.points, 620);
  const score = Math.max(450, Math.min(820, raw));
  const grade = gradeOf(score);
  const factor = AMOUNT_FACTOR[grade];
  const amount = factor && input.requestedAmount.mul(factor).div(1000).floor().mul(1000);
  const reasons = contributions
    .filter((c) => c.points !== 0)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points)) // stable: keeps FACTS_IN_TIE_ORDER order on ties
    .slice(0, 3)
    .map(({ points, code, staffText }) => ({
      code: code as ReasonCode,
      direction: points > 0 ? ('positive' as const) : ('negative' as const),
      staffText: staffText as string,
      borrowerText: REASONS[code as ReasonCode],
    }));
  return {
    score,
    grade,
    probabilityOfDefault: Decimal.max(
      '0.006',
      new Decimal(900 - score).div(9).toDecimalPlaces(0).div(1000),
    ),
    recommended: amount && amount.gt(0) ? { amount, tenorMonths: input.tenorMonths } : null,
    reasons,
    modelVersion: MODEL_VERSION,
  };
}
