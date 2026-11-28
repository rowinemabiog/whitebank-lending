import { IncomeVerification, IncomeVerificationClient } from '../../src/integration-hub';

export class BrokenIncomeVerification extends IncomeVerificationClient {
  async verify(): Promise<IncomeVerification> {
    return {
      outcome: 'verified',
      verifiedMonthlyIncome: 78000,
      source: 'bank',
      employer: 'Lumen Health Systems',
      monthsOfHistory: 24,
    } as unknown as IncomeVerification;
  }
}
