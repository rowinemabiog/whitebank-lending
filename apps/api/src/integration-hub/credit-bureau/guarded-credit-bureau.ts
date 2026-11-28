import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import { BureauInquiry, CreditBureauClient, CreditReport, isCreditReport } from './credit-bureau';

export class GuardedCreditBureau extends CreditBureauClient {
  constructor(
    private readonly inner: CreditBureauClient,
    private readonly ms: number,
  ) {
    super();
  }

  async pull(inquiry: BureauInquiry): Promise<CreditReport> {
    const report = await withTimeout(() => this.inner.pull(inquiry), this.ms, 'credit-bureau');
    if (!isCreditReport(report)) throw new ProviderUnavailable('credit-bureau', 'malformed');
    return report;
  }
}
