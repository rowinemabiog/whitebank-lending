import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import { KycInquiry, KycClient, KycResult, isKycResult } from './kyc';

export class GuardedKyc extends KycClient {
  constructor(
    private readonly inner: KycClient,
    private readonly ms: number,
  ) {
    super();
  }

  async verify(inquiry: KycInquiry): Promise<KycResult> {
    const result = await withTimeout(() => this.inner.verify(inquiry), this.ms, 'kyc');
    if (!isKycResult(result)) throw new ProviderUnavailable('kyc', 'malformed');
    return result;
  }
}
