import { PERSONAS } from '../simulated/personas';
import { simulate } from '../simulated/simulate';
import { KycClient, KycInquiry, KycResult } from './kyc';

export class SimulatedKyc extends KycClient {
  async verify({ subjectRef }: KycInquiry): Promise<KycResult> {
    const result = await simulate(PERSONAS[subjectRef]?.kyc, 'kyc', { outcome: 'passed' });
    return {
      ...(result ?? { outcome: 'pass', liveness: 'pass', reasons: [] }),
      providerMode: 'simulated',
    };
  }
}
