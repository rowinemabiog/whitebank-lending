import { setTimeout as sleep } from 'node:timers/promises';
import { Decimal } from '../../common/money';
import { ProviderUnavailable } from '../provider-unavailable';
import { PERSONAS } from '../simulated/personas';
import { IncomeInquiry, IncomeVerification, IncomeVerificationClient } from './income-verification';

export class SimulatedIncomeVerification extends IncomeVerificationClient {
  async verify({
    applicantRef,
    declaredMonthlyIncome,
  }: IncomeInquiry): Promise<IncomeVerification> {
    const income = PERSONAS[applicantRef]?.income;
    if (!income) return { outcome: 'unverified', providerMode: 'simulated' };
    if (income.delayMs) await sleep(income.delayMs);
    switch (income.fail) {
      case 'outage':
        throw new ProviderUnavailable('income-verification', 'outage');
      case 'timeout':
        return new Promise<never>(() => {});
      case 'malformed':
        return {
          outcome: 'verified',
          providerMode: 'simulated',
          verifiedMonthlyIncome: 78000,
          source: 'bank',
        } as unknown as IncomeVerification;
    }
    const { ratioOfDeclared, source, employer, monthsOfHistory } = income.result!;
    return {
      outcome: 'verified',
      providerMode: 'simulated',
      verifiedMonthlyIncome: declaredMonthlyIncome
        .times(ratioOfDeclared)
        .toDecimalPlaces(2, Decimal.ROUND_DOWN),
      source,
      employer,
      monthsOfHistory,
    };
  }
}
