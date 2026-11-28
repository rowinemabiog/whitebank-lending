import type { ProviderMode } from '../provider-mode';

export interface FraudInquiry {
  /** Synthetic applicant reference (`SYN-…`) until intake brings identity fields. */
  subjectRef: string;
}

export interface FraudSignal {
  /** Stable code rules key on, e.g. `velocity`. */
  code: string;
  description: string;
}

export interface FraudAssessment {
  riskLevel: 'low' | 'medium' | 'high';
  /** At least one for medium or high. */
  signals: FraudSignal[];
  providerMode: ProviderMode;
}

/** A fraud provider as lending sees it (LND-IH-001). Inject this class; the module picks the provider. */
export abstract class FraudClient {
  abstract assess(inquiry: FraudInquiry): Promise<FraudAssessment>;
}

export function reportProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['assessment is not an object'];
  const problems: string[] = [];
  if (!['simulated', 'sandbox', 'live'].includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (!['low', 'medium', 'high'].includes(r.riskLevel as string))
    problems.push('riskLevel is not low, medium or high');
  if (!Array.isArray(r.signals)) return [...problems, 'signals is not a list'];
  r.signals.forEach((s: Record<string, unknown> | null, i: number) => {
    for (const field of ['code', 'description'])
      if (typeof s?.[field] !== 'string' || !s[field])
        problems.push(`signals[${i}].${field} is not a non-empty string`);
  });
  if ((r.riskLevel === 'medium' || r.riskLevel === 'high') && r.signals.length === 0)
    problems.push('a medium or high risk must give a signal');
  return problems;
}

export const isFraudAssessment = (value: unknown): value is FraudAssessment =>
  reportProblems(value).length === 0;
