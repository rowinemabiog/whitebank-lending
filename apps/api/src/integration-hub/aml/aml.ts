import type { ProviderMode } from '../provider-mode';

export interface AmlInquiry {
  /** Synthetic applicant reference (`SYN-…`) until intake brings identity fields. */
  subjectRef: string;
}

export interface AmlMatch {
  /** The watchlist hit, e.g. `OFAC SDN (simulated)`. */
  listName: string;
  summary: string;
}

export type AmlResult =
  | { outcome: 'clear'; providerMode: ProviderMode }
  | { outcome: 'match'; providerMode: ProviderMode; matches: AmlMatch[] };

/** An AML and sanctions screening provider as lending sees it (LND-IH-001, LND-CMP-005). */
export abstract class AmlClient {
  abstract screen(inquiry: AmlInquiry): Promise<AmlResult>;
}

export function reportProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['result is not an object'];
  const problems: string[] = [];
  if (!['simulated', 'sandbox', 'live'].includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (r.outcome === 'clear') return problems;
  if (r.outcome !== 'match') return [...problems, 'outcome is neither clear nor match'];
  if (!Array.isArray(r.matches) || r.matches.length === 0)
    return [...problems, 'matches is not a non-empty list'];
  r.matches.forEach((m: Record<string, unknown> | null, i: number) => {
    for (const field of ['listName', 'summary'])
      if (typeof m?.[field] !== 'string' || !m[field])
        problems.push(`matches[${i}].${field} is not a non-empty string`);
  });
  return problems;
}

export const isAmlResult = (value: unknown): value is AmlResult =>
  reportProblems(value).length === 0;
