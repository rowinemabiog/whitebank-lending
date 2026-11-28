import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import {
  IncomeInquiry,
  IncomeVerification,
  IncomeVerificationClient,
  isIncomeVerification,
} from './income-verification';

export class GuardedIncomeVerification extends IncomeVerificationClient {
  constructor(
    private readonly inner: IncomeVerificationClient,
    private readonly ms: number,
  ) {
    super();
  }

  async verify(inquiry: IncomeInquiry): Promise<IncomeVerification> {
    const result = await withTimeout(
      () => this.inner.verify(inquiry),
      this.ms,
      'income-verification',
    );
    if (!isIncomeVerification(result))
      throw new ProviderUnavailable('income-verification', 'malformed');
    return result;
  }
}
