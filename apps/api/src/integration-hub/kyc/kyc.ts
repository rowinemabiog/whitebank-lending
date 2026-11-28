import type { ProviderMode } from '../provider-mode';

export interface KycInquiry {
  /** Synthetic applicant reference (`SYN-…`) until intake brings identity fields. */
  subjectRef: string;
}

export interface KycResult {
  outcome: 'pass' | 'fail';
  liveness: 'pass' | 'fail';
  /** Why it failed, e.g. `face-mismatch`; empty on a pass. */
  reasons: string[];
  providerMode: ProviderMode;
}

/** An eKYC provider as lending sees it (LND-IH-001). Inject this class; the module picks the provider. */
export abstract class KycClient {
  abstract verify(inquiry: KycInquiry): Promise<KycResult>;
}

export function reportProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['result is not an object'];
  const problems: string[] = [];
  if (!['simulated', 'sandbox', 'live'].includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (!['pass', 'fail'].includes(r.outcome as string))
    problems.push('outcome is neither pass nor fail');
  if (!['pass', 'fail'].includes(r.liveness as string))
    problems.push('liveness is neither pass nor fail');
  if (!Array.isArray(r.reasons) || !r.reasons.every((x) => typeof x === 'string' && x))
    return [...problems, 'reasons is not a list of non-empty strings'];
  if (r.outcome === 'pass' && (r.liveness !== 'pass' || r.reasons.length > 0))
    problems.push('a pass must have liveness pass and no reasons');
  if (r.outcome === 'fail' && r.reasons.length === 0) problems.push('a fail must give a reason');
  return problems;
}

export const isKycResult = (value: unknown): value is KycResult =>
  reportProblems(value).length === 0;
