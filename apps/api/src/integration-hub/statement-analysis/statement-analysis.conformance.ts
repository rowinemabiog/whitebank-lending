import type { ProviderMode } from '../provider-mode';
import { reportProblems, StatementAnalysis, StatementAnalysisClient } from './statement-analysis';

export interface StatementAnalysisSubjects {
  /** An applicant whose statements the provider analyses. */
  analysed: string;
  /** An applicant the provider returns no analysis for. */
  notAnalysed: string;
}

const STATEMENT = {
  fileName: 'statement-synthetic.pdf',
  contentType: 'application/pdf',
  content: Buffer.from('%PDF-1.4 synthetic statement'),
};

/**
 * The statement-analysis conformance suite (LND-IH-009): every way `client` breaks the result
 * contract, the mode label or the expected outcome. Empty means it conforms. It never checks the
 * figures: sandbox and live test subjects have their own.
 */
export async function runStatementAnalysisConformance(
  client: StatementAnalysisClient,
  subjects: StatementAnalysisSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  const cases = [
    ['analysed', 'analysed'],
    ['notAnalysed', 'no-analysis'],
  ] as const;
  for (const [name, outcome] of cases) {
    let result: StatementAnalysis;
    try {
      result = await client.analyse({ applicantRef: subjects[name], statements: [STATEMENT] });
    } catch (e) {
      failures.push(`${name}: analyse failed (${(e as Error).message})`);
      continue;
    }
    failures.push(...reportProblems(result).map((p) => `${name}: ${p}`));
    if (result?.providerMode !== undefined && result.providerMode !== expectedMode)
      failures.push(`${name}: labelled ${result.providerMode}, expected ${expectedMode}`);
    if (result?.outcome !== outcome) failures.push(`${name}: expected ${outcome}`);
  }
  return failures;
}
