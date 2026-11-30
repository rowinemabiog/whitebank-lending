import { REASONS, type ScoreResult } from '../ai-scoring';
import { Decimal, formatMoney } from '../common/money';
import type { Outcome } from './decision.entity';

/** A tenant's rule set parameters. Ratios are decimal strings (ADR-0003 R2). */
export const isRuleSetParameters = (v: unknown): v is RuleSetParameters => {
  const r = v as Record<string, unknown> | null;
  return (
    typeof r === 'object' &&
    r !== null &&
    ['minAge', 'maxAge', 'defaultDelinquencyDays', 'approveFrom', 'declineBelow'].every((k) =>
      Number.isInteger(r[k]),
    ) &&
    ['maxDebtToIncome', 'maxIncomeMismatch'].every(
      (k) => typeof r[k] === 'string' && /^\d+(\.\d+)?$/.test(r[k] as string),
    )
  );
};

export interface RuleSetParameters {
  minAge: number;
  maxAge: number;
  defaultDelinquencyDays: number;
  maxDebtToIncome: string;
  maxIncomeMismatch: string;
  approveFrom: number;
  declineBelow: number;
}

export const CHECK_CATEGORIES = [
  'credit-bureau',
  'kyc',
  'aml',
  'fraud',
  'income-verification',
] as const;
export type CheckCategory = (typeof CHECK_CATEGORIES)[number];

/** The normalised result of each check, Decimals as strings, as stored in the decision record. */
export type Checks = Record<
  CheckCategory,
  | { status: 'ok'; providerMode: string; result: object }
  // providerMode is absent on records decided before it was kept for unavailable checks.
  | { status: 'unavailable'; reason: string; providerMode?: string }
>;

/** What the rules and the score use. Money and ratios are decimal strings; a fact whose check was unavailable is null. */
export interface Facts {
  asOf: string;
  ageYears: number;
  amount: string;
  tenorMonths: number;
  declaredMonthlyIncome: string;
  /** Null when unverified. */
  verifiedMonthlyIncome: string | null;
  /** 0 when income is unverified. */
  employmentMonths: number | null;
  bureauFile: 'full' | 'thin' | 'none' | null;
  bureauScore: number | null;
  monthlyInstallments: string | null;
  /** Null on a no-hit. */
  worstDelinquencyDays: number | null;
  debtToIncome: string | null;
  /** Null when unverified. */
  incomeMismatch: string | null;
  /** List names of the AML matches; empty when clear. */
  amlMatchLists: string[] | null;
  fraudRisk: 'low' | 'medium' | 'high' | null;
  kycOutcome: 'pass' | 'fail' | null;
}

export const RULE_IDS = [
  'age',
  'sanctions',
  'default',
  'debt_to_income',
  'income_verified',
  'income_mismatch',
  'bureau_file',
  'fraud_identity',
  'auto_approval_limit',
] as const;
export type RuleId = (typeof RULE_IDS)[number];

export const TRIGGER_CODES = [
  'DEBT_TO_INCOME',
  'INCOME_NOT_VERIFIED',
  'INCOME_MISMATCH',
  'THIN_FILE',
  'FRAUD_OR_IDENTITY',
  'AMOUNT_ABOVE_LIMIT',
  'SCORE_IN_REFERRAL_BAND',
  'PROVIDER_UNAVAILABLE',
  'AUTOMATION_NOT_LIVE',
  'NO_RULE_SET',
] as const;
export type TriggerCode = (typeof TRIGGER_CODES)[number];

export const POLICY_REQUIREMENTS_NOT_MET = 'POLICY_REQUIREMENTS_NOT_MET';
const POLICY_TEXT = 'Your application does not meet our current lending requirements.';

export const borrowerReasons = (codes: string[]): { code: string; text: string }[] =>
  codes.map((code) => ({
    code,
    text: Object.hasOwn(REASONS, code) ? REASONS[code as keyof typeof REASONS] : POLICY_TEXT,
  }));

export interface RuleResult {
  id: RuleId;
  kind: 'knockout' | 'referral';
  result: 'pass' | 'fail' | 'not_evaluated';
  value: string;
}

export interface Trigger {
  code: TriggerCode;
  detail: string;
}

export interface EvaluateInput {
  parameters: RuleSetParameters | null;
  product: { automation: 'off' | 'shadow' | 'live'; autoApprovalLimit: Decimal };
  facts: Facts;
  unavailable: readonly { category: CheckCategory; reason: string }[];
  score: (facts: Facts) => ScoreResult;
}

export interface Evaluation {
  ruleResults: RuleResult[];
  triggers: Trigger[];
  /** What the rules and bands gave; null without a rule set. */
  rulesOutcome: Outcome | null;
  outcome: Outcome;
  score: ScoreResult | null;
  borrowerReasonCodes: string[];
}

interface Rule {
  id: RuleId;
  kind: RuleResult['kind'];
  needs: CheckCategory[];
  trigger?: TriggerCode;
  check: (
    f: Facts,
    p: RuleSetParameters,
    i: EvaluateInput,
  ) => { fail: boolean; value: string } | null;
}

const pct = (ratio: Decimal) =>
  `${ratio.mul(100).toDecimalPlaces(1, Decimal.ROUND_DOWN).toString()}%`;

const RULES: Rule[] = [
  {
    id: 'age',
    kind: 'knockout',
    needs: [],
    check: (f, p) => ({
      fail: f.ageYears < p.minAge || f.ageYears > p.maxAge,
      value: `${f.ageYears} years`,
    }),
  },
  {
    id: 'sanctions',
    kind: 'knockout',
    needs: ['aml'],
    check: (f) => ({
      fail: f.amlMatchLists!.length > 0,
      value: f.amlMatchLists!.length ? `Match: ${f.amlMatchLists!.join(', ')}` : 'Clear',
    }),
  },
  {
    id: 'default',
    kind: 'knockout',
    needs: ['credit-bureau'],
    check: (f, p) =>
      f.worstDelinquencyDays === null
        ? { fail: false, value: 'No bureau record' }
        : {
            fail: f.worstDelinquencyDays >= p.defaultDelinquencyDays,
            value: `Worst delinquency ${f.worstDelinquencyDays} days`,
          },
  },
  {
    id: 'debt_to_income',
    kind: 'referral',
    needs: ['credit-bureau', 'income-verification'],
    trigger: 'DEBT_TO_INCOME',
    check: (f, p) => {
      const dti = new Decimal(f.debtToIncome!);
      return { fail: dti.gt(p.maxDebtToIncome), value: pct(dti) };
    },
  },
  {
    id: 'income_verified',
    kind: 'referral',
    needs: ['income-verification'],
    trigger: 'INCOME_NOT_VERIFIED',
    check: (f) => ({
      fail: f.verifiedMonthlyIncome === null,
      value: f.verifiedMonthlyIncome === null ? 'Not verified' : 'Verified',
    }),
  },
  {
    id: 'income_mismatch',
    kind: 'referral',
    needs: ['income-verification'],
    trigger: 'INCOME_MISMATCH',
    check: (f, p) => {
      if (f.incomeMismatch === null) return null;
      const mismatch = new Decimal(f.incomeMismatch);
      return { fail: mismatch.gt(p.maxIncomeMismatch), value: pct(mismatch) };
    },
  },
  {
    id: 'bureau_file',
    kind: 'referral',
    needs: ['credit-bureau'],
    trigger: 'THIN_FILE',
    check: (f) => ({
      fail: f.bureauFile !== 'full',
      value:
        f.bureauFile === 'full'
          ? `Full file, score ${f.bureauScore}`
          : f.bureauFile === 'thin'
            ? 'Thin file'
            : 'No bureau record',
    }),
  },
  {
    id: 'fraud_identity',
    kind: 'referral',
    needs: ['fraud', 'kyc'],
    trigger: 'FRAUD_OR_IDENTITY',
    check: (f) => ({
      fail: f.fraudRisk !== 'low' || f.kycOutcome === 'fail',
      value: `Fraud risk ${f.fraudRisk}, KYC ${f.kycOutcome}`,
    }),
  },
  {
    id: 'auto_approval_limit',
    kind: 'referral',
    needs: [],
    trigger: 'AMOUNT_ABOVE_LIMIT',
    check: (f, _p, i) => ({
      fail: new Decimal(f.amount).gt(i.product.autoApprovalLimit),
      value: `${f.amount} of ${formatMoney(i.product.autoApprovalLimit)}`,
    }),
  },
];

export function evaluate(input: EvaluateInput): Evaluation {
  const { parameters: p, facts, unavailable } = input;
  const down = new Set(unavailable.map((u) => u.category));
  const ruleResults: RuleResult[] = [];
  const triggers: Trigger[] = [];

  if (!p) triggers.push({ code: 'NO_RULE_SET', detail: 'No rule set for this product' });
  else
    for (const rule of RULES) {
      const r = rule.needs.some((c) => down.has(c)) ? null : rule.check(facts, p, input);
      const { id, kind } = rule;
      if (!r) {
        ruleResults.push({ id, kind, result: 'not_evaluated', value: 'Not available' });
        continue;
      }
      ruleResults.push({ id, kind, result: r.fail ? 'fail' : 'pass', value: r.value });
      if (r.fail && rule.trigger) triggers.push({ code: rule.trigger, detail: r.value });
    }
  for (const u of unavailable)
    triggers.push({ code: 'PROVIDER_UNAVAILABLE', detail: `${u.category}: ${u.reason}` });

  const knockedOut = ruleResults.some((r) => r.kind === 'knockout' && r.result === 'fail');
  const score = p && !knockedOut && down.size === 0 ? input.score(facts) : null;

  let rulesOutcome: Outcome | null = null;
  if (knockedOut) rulesOutcome = 'declined';
  else if (p) {
    const band: Outcome = !score
      ? 'referred'
      : score.score >= p.approveFrom
        ? 'approved'
        : score.score >= p.declineBelow
          ? 'referred'
          : 'declined';
    if (score && band === 'referred')
      triggers.push({ code: 'SCORE_IN_REFERRAL_BAND', detail: `Score ${score.score}` });
    rulesOutcome = triggers.length ? 'referred' : band;
  }

  let outcome: Outcome = rulesOutcome ?? 'referred';
  if (!knockedOut && input.product.automation !== 'live') {
    triggers.push({
      code: 'AUTOMATION_NOT_LIVE',
      detail: `Product automation is ${input.product.automation}`,
    });
    outcome = 'referred';
  }

  const borrowerReasonCodes =
    outcome !== 'declined'
      ? []
      : knockedOut
        ? [POLICY_REQUIREMENTS_NOT_MET]
        : (() => {
            const codes = score!.reasons
              .filter((r) => r.direction === 'negative')
              .map((r) => r.code);
            return codes.length ? codes : [POLICY_REQUIREMENTS_NOT_MET];
          })();

  return { ruleResults, triggers, rulesOutcome, outcome, score, borrowerReasonCodes };
}
