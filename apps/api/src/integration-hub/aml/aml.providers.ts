import { resolveMode, timeoutMs } from '../provider-mode';
import { GuardedAml } from './guarded-aml';
import { AmlClient } from './aml';
import { SimulatedAml } from './simulated-aml';

export const amlProviders = [
  {
    provide: AmlClient,
    useFactory: (): AmlClient => {
      const mode = resolveMode('AML_MODE');
      const ms = timeoutMs('AML_TIMEOUT_MS');
      if (mode !== 'simulated') throw new Error(`AML_MODE: no ${mode} AML provider yet`);
      return new GuardedAml(new SimulatedAml(), ms);
    },
  },
];
