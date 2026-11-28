import type { ProviderMode } from '../provider-mode';
import { CreditBureauClient, CreditReport, reportProblems } from './credit-bureau';

export interface ConformanceSubjects {
  /** A subject the provider reports as a scored hit. */
  hit: string;
  /** A subject the provider reports as a hit too thin to score. */
  thinFile: string;
  /** A subject the provider has no file for. */
  noHit: string;
}

/**
 * The credit-bureau conformance suite (LND-IH-009): every way `client` breaks the report contract,
 * the mode label or the no-hit rule. Empty means it conforms. Every provider must pass it before it
 * is enabled; sandbox and live providers pass their vendor's test subjects.
 */
export async function runCreditBureauConformance(
  client: CreditBureauClient,
  subjects: ConformanceSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  const check = async (
    name: keyof ConformanceSubjects,
    expect: (r: CreditReport) => string | undefined,
  ) => {
    let report: CreditReport;
    try {
      report = await client.pull({ subjectRef: subjects[name] });
    } catch (e) {
      failures.push(`${name}: pull failed (${(e as Error).message})`);
      return;
    }
    failures.push(...reportProblems(report).map((p) => `${name}: ${p}`));
    if (report?.providerMode !== undefined && report.providerMode !== expectedMode)
      failures.push(`${name}: labelled ${report.providerMode}, expected ${expectedMode}`);
    const problem = expect(report);
    if (problem) failures.push(`${name}: ${problem}`);
  };

  await check('hit', (r) =>
    r?.outcome !== 'hit' || r.score === null ? 'expected a hit with a score' : undefined,
  );
  await check('thinFile', (r) =>
    r?.outcome !== 'hit' || r.score !== null ? 'expected a hit without a score' : undefined,
  );
  await check('noHit', (r) => (r?.outcome !== 'no-hit' ? 'expected a no-hit' : undefined));
  return failures;
}
