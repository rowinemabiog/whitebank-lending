import { resolveMode, timeoutMs } from '../provider-mode';
import { GuardedKyc } from './guarded-kyc';
import { KycClient } from './kyc';
import { SimulatedKyc } from './simulated-kyc';

export const kycProviders = [
  {
    provide: KycClient,
    useFactory: (): KycClient => {
      const mode = resolveMode('KYC_MODE');
      const ms = timeoutMs('KYC_TIMEOUT_MS');
      if (mode !== 'simulated') throw new Error(`KYC_MODE: no ${mode} KYC provider yet`);
      return new GuardedKyc(new SimulatedKyc(), ms);
    },
  },
];
