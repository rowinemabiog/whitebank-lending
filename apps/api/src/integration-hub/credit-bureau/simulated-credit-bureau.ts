import { setTimeout as sleep } from 'node:timers/promises';
import { money } from '../../common/money';
import { ProviderUnavailable } from '../provider-unavailable';
import { PERSONAS } from '../simulated/personas';
import { BureauInquiry, CreditBureauClient, CreditReport } from './credit-bureau';

export class SimulatedCreditBureau extends CreditBureauClient {
  async pull({ subjectRef }: BureauInquiry): Promise<CreditReport> {
    const bureau = PERSONAS[subjectRef]?.bureau;
    if (!bureau) return { outcome: 'no-hit', providerMode: 'simulated' };
    if (bureau.delayMs) await sleep(bureau.delayMs);
    switch (bureau.fail) {
      case 'outage':
        throw new ProviderUnavailable('credit-bureau', 'outage');
      case 'timeout':
        return new Promise<never>(() => {});
      case 'malformed':
        return {
          outcome: 'hit',
          providerMode: 'simulated',
          score: 'A+',
          activeLoans: [{ outstandingBalance: 85000 }],
        } as unknown as CreditReport;
    }
    const report = bureau.report!;
    return {
      outcome: 'hit',
      providerMode: 'simulated',
      score: report.score,
      activeLoans: report.activeLoans.map((l) => ({
        productType: l.productType,
        outstandingBalance: money(l.outstandingBalance),
        monthlyInstallment: money(l.monthlyInstallment),
      })),
      worstDelinquencyDays: report.worstDelinquencyDays,
    };
  }
}
