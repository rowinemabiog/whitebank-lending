import { resolveMode, timeoutMs } from '../provider-mode';
import { GuardedStatementAnalysis } from './guarded-statement-analysis';
import { StatementAnalysisClient } from './statement-analysis';
import { SimulatedStatementAnalysis } from './simulated-statement-analysis';

export const statementAnalysisProviders = [
  {
    provide: StatementAnalysisClient,
    useFactory: (): StatementAnalysisClient => {
      const mode = resolveMode('STATEMENT_ANALYSIS_MODE');
      const ms = timeoutMs('STATEMENT_ANALYSIS_TIMEOUT_MS');
      if (mode !== 'simulated')
        throw new Error(`STATEMENT_ANALYSIS_MODE: no ${mode} statement analysis provider yet`);
      return new GuardedStatementAnalysis(new SimulatedStatementAnalysis(), ms);
    },
  },
];
