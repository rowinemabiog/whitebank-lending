import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import {
  isStatementAnalysis,
  StatementAnalysis,
  StatementAnalysisClient,
  StatementInquiry,
} from './statement-analysis';

export class GuardedStatementAnalysis extends StatementAnalysisClient {
  constructor(
    private readonly inner: StatementAnalysisClient,
    private readonly ms: number,
  ) {
    super();
  }

  async analyse(inquiry: StatementInquiry): Promise<StatementAnalysis> {
    const result = await withTimeout(
      () => this.inner.analyse(inquiry),
      this.ms,
      'statement-analysis',
    );
    if (!isStatementAnalysis(result))
      throw new ProviderUnavailable('statement-analysis', 'malformed');
    return result;
  }
}
