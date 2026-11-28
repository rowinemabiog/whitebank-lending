import type { ProviderMode } from '../provider-mode';
import { AmlClient, AmlResult, reportProblems } from './aml';

export interface AmlSubjects {
  /** A subject the provider screens as clear. */
  clear: string;
  /** A subject the provider screens as a watchlist match. */
  match: string;
}

/**
 * The AML conformance suite (LND-IH-009): every way `client` breaks the result contract, the mode
 * label or the expected outcomes. Empty means it conforms. Every provider must pass it before it is
 * enabled; sandbox and live providers pass their vendor's test subjects.
 */
export async function runAmlConformance(
  client: AmlClient,
  subjects: AmlSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  for (const name of ['clear', 'match'] as const) {
    let result: AmlResult;
    try {
      result = await client.screen({ subjectRef: subjects[name] });
    } catch (e) {
      failures.push(`${name}: screen failed (${(e as Error).message})`);
      continue;
    }
    failures.push(...reportProblems(result).map((p) => `${name}: ${p}`));
    if (result?.providerMode !== undefined && result.providerMode !== expectedMode)
      failures.push(`${name}: labelled ${result.providerMode}, expected ${expectedMode}`);
    if (result?.outcome !== name) failures.push(`${name}: expected outcome ${name}`);
  }
  return failures;
}
