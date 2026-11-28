import type { ProviderMode } from '../provider-mode';
import { FraudAssessment, FraudClient, reportProblems } from './fraud';

export interface FraudSubjects {
  /** A subject the provider assesses as low risk. */
  low: string;
  /** A subject the provider assesses as high risk. */
  high: string;
}

/**
 * The fraud conformance suite (LND-IH-009): every way `client` breaks the assessment contract, the
 * mode label or the expected risk levels. Empty means it conforms. Every provider must pass it before
 * it is enabled; sandbox and live providers pass their vendor's test subjects.
 */
export async function runFraudConformance(
  client: FraudClient,
  subjects: FraudSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  for (const name of ['low', 'high'] as const) {
    let result: FraudAssessment;
    try {
      result = await client.assess({ subjectRef: subjects[name] });
    } catch (e) {
      failures.push(`${name}: assess failed (${(e as Error).message})`);
      continue;
    }
    failures.push(...reportProblems(result).map((p) => `${name}: ${p}`));
    if (result?.providerMode !== undefined && result.providerMode !== expectedMode)
      failures.push(`${name}: labelled ${result.providerMode}, expected ${expectedMode}`);
    if (result?.riskLevel !== name) failures.push(`${name}: expected risk level ${name}`);
  }
  return failures;
}
