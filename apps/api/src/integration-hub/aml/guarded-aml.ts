import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import { AmlInquiry, AmlClient, AmlResult, isAmlResult } from './aml';

export class GuardedAml extends AmlClient {
  constructor(
    private readonly inner: AmlClient,
    private readonly ms: number,
  ) {
    super();
  }

  async screen(inquiry: AmlInquiry): Promise<AmlResult> {
    const result = await withTimeout(() => this.inner.screen(inquiry), this.ms, 'aml');
    if (!isAmlResult(result)) throw new ProviderUnavailable('aml', 'malformed');
    return result;
  }
}
