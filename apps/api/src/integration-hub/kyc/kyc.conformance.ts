import type { ProviderMode } from '../provider-mode';
import { KycClient, KycResult, reportProblems } from './kyc';

export interface KycSubjects {
  /** A subject the provider verifies as a pass. */
  pass: string;
  /** A subject the provider verifies as a fail. */
  fail: string;
}

/**
 * The KYC conformance suite (LND-IH-009): every way `client` breaks the result contract, the mode
 * label or the expected outcomes. Empty means it conforms. Every provider must pass it before it is
 * enabled; sandbox and live providers pass their vendor's test subjects.
 */
export async function runKycConformance(
  client: KycClient,
  subjects: KycSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  for (const name of ['pass', 'fail'] as const) {
    let result: KycResult;
    try {
      result = await client.verify({ subjectRef: subjects[name] });
    } catch (e) {
      failures.push(`${name}: verify failed (${(e as Error).message})`);
      continue;
    }
    failures.push(...reportProblems(result).map((p) => `${name}: ${p}`));
    if (result?.providerMode !== undefined && result.providerMode !== expectedMode)
      failures.push(`${name}: labelled ${result.providerMode}, expected ${expectedMode}`);
    if (result?.outcome !== name) failures.push(`${name}: expected outcome ${name}`);
  }
  return failures;
}
