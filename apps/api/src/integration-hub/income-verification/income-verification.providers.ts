import { resolveMode, timeoutMs } from '../provider-mode';
import { GuardedIncomeVerification } from './guarded-income-verification';
import { IncomeVerificationClient } from './income-verification';
import { SimulatedIncomeVerification } from './simulated-income-verification';

export const incomeVerificationProviders = [
  {
    provide: IncomeVerificationClient,
    useFactory: (): IncomeVerificationClient => {
      const mode = resolveMode('INCOME_VERIFICATION_MODE');
      const ms = timeoutMs('INCOME_VERIFICATION_TIMEOUT_MS');
      if (mode !== 'simulated')
        throw new Error(`INCOME_VERIFICATION_MODE: no ${mode} income verification provider yet`);
      return new GuardedIncomeVerification(new SimulatedIncomeVerification(), ms);
    },
  },
];
