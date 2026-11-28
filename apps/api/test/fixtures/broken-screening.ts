import {
  AmlClient,
  AmlResult,
  FraudAssessment,
  FraudClient,
  KycClient,
  KycResult,
} from '../../src/integration-hub';

export class BrokenKyc extends KycClient {
  async verify(): Promise<KycResult> {
    return { outcome: 'pass', liveness: 'pass', reasons: ['face-mismatch'] } as KycResult;
  }
}

export class BrokenAml extends AmlClient {
  async screen(): Promise<AmlResult> {
    return { outcome: 'match', matches: [] } as unknown as AmlResult;
  }
}

export class BrokenFraud extends FraudClient {
  async assess(): Promise<FraudAssessment> {
    return { riskLevel: 'high', signals: [] } as unknown as FraudAssessment;
  }
}
