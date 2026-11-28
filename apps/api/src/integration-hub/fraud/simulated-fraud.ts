import { PERSONAS } from '../simulated/personas';
import { simulate } from '../simulated/simulate';
import { FraudAssessment, FraudClient, FraudInquiry } from './fraud';

export class SimulatedFraud extends FraudClient {
  async assess({ subjectRef }: FraudInquiry): Promise<FraudAssessment> {
    const result = await simulate(PERSONAS[subjectRef]?.fraud, 'fraud', {
      riskLevel: 'severe',
      signals: 'velocity',
    });
    return { ...(result ?? { riskLevel: 'low', signals: [] }), providerMode: 'simulated' };
  }
}
