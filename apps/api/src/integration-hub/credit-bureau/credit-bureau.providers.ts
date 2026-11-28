import { resolveMode, timeoutMs } from '../provider-mode';
import { CreditBureauClient } from './credit-bureau';
import { GuardedCreditBureau } from './guarded-credit-bureau';
import { SimulatedCreditBureau } from './simulated-credit-bureau';

export const creditBureauProviders = [
  {
    provide: CreditBureauClient,
    useFactory: (): CreditBureauClient => {
      const mode = resolveMode('CREDIT_BUREAU_MODE');
      const ms = timeoutMs('CREDIT_BUREAU_TIMEOUT_MS');
      if (mode !== 'simulated')
        throw new Error(`CREDIT_BUREAU_MODE: no ${mode} credit bureau provider yet`);
      return new GuardedCreditBureau(new SimulatedCreditBureau(), ms);
    },
  },
];
