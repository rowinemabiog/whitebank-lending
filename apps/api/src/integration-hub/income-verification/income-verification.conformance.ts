import { money } from '../../common/money';
import type { ProviderMode } from '../provider-mode';
import {
  IncomeVerification,
  IncomeVerificationClient,
  reportProblems,
} from './income-verification';

export interface IncomeConformanceSubjects {
  /** An applicant the provider verifies. */
  verified: string;
  /** An applicant the provider has no income record for. */
  unverified: string;
}

/**
 * The income-verification conformance suite (LND-IH-009): every way `client` breaks the result
 * contract, the mode label or the expected outcome. Empty means it conforms. It never compares the
 * verified figure with the declared one: sandbox and live test subjects do not echo it.
 */
export async function runIncomeVerificationConformance(
  client: IncomeVerificationClient,
  subjects: IncomeConformanceSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  for (const name of ['verified', 'unverified'] as const) {
    let result: IncomeVerification;
    try {
      result = await client.verify({
        applicantRef: subjects[name],
        declaredMonthlyIncome: money('50000.00'),
      });
    } catch (e) {
      failures.push(`${name}: verify failed (${(e as Error).message})`);
      continue;
    }
    failures.push(...reportProblems(result).map((p) => `${name}: ${p}`));
    if (result?.providerMode !== undefined && result.providerMode !== expectedMode)
      failures.push(`${name}: labelled ${result.providerMode}, expected ${expectedMode}`);
    if (result?.outcome !== name) failures.push(`${name}: expected ${name}`);
  }
  return failures;
}
