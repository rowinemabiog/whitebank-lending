import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import { FraudInquiry, FraudClient, FraudAssessment, isFraudAssessment } from './fraud';

export class GuardedFraud extends FraudClient {
  constructor(
    private readonly inner: FraudClient,
    private readonly ms: number,
  ) {
    super();
  }

  async assess(inquiry: FraudInquiry): Promise<FraudAssessment> {
    const result = await withTimeout(() => this.inner.assess(inquiry), this.ms, 'fraud');
    if (!isFraudAssessment(result)) throw new ProviderUnavailable('fraud', 'malformed');
    return result;
  }
}
