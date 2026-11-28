import { resolveMode, timeoutMs } from '../provider-mode';
import { GuardedFraud } from './guarded-fraud';
import { FraudClient } from './fraud';
import { SimulatedFraud } from './simulated-fraud';

export const fraudProviders = [
  {
    provide: FraudClient,
    useFactory: (): FraudClient => {
      const mode = resolveMode('FRAUD_MODE');
      const ms = timeoutMs('FRAUD_TIMEOUT_MS');
      if (mode !== 'simulated') throw new Error(`FRAUD_MODE: no ${mode} fraud provider yet`);
      return new GuardedFraud(new SimulatedFraud(), ms);
    },
  },
];
