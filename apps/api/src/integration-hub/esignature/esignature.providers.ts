import { resolveMode, timeoutMs } from '../provider-mode';
import { EsignatureClient } from './esignature';
import { GuardedEsignature } from './guarded-esignature';
import { SimulatedEsignature } from './simulated-esignature';

export const esignatureProviders = [
  {
    provide: EsignatureClient,
    useFactory: (): EsignatureClient => {
      const mode = resolveMode('ESIGNATURE_MODE');
      const ms = timeoutMs('ESIGNATURE_TIMEOUT_MS');
      if (mode !== 'simulated')
        throw new Error(`ESIGNATURE_MODE: no ${mode} e-signature provider yet`);
      return new GuardedEsignature(new SimulatedEsignature(), ms);
    },
  },
];
