import { CreditBureauClient, CreditReport } from '../../src/integration-hub';

export class BrokenCreditBureau extends CreditBureauClient {
  async pull(): Promise<CreditReport> {
    return {
      outcome: 'hit',
      score: 1200,
      activeLoans: [
        { productType: 'personal', outstandingBalance: 85000, monthlyInstallment: 4500 },
      ],
      worstDelinquencyDays: 0,
    } as unknown as CreditReport;
  }
}
