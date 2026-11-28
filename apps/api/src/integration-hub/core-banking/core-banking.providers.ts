import { resolveMode } from '../provider-mode';
import { CoreBankingClient } from './core-banking';
import { SimulatedCoreBanking } from './simulated-core-banking';

export const coreBankingProviders = [
  {
    provide: CoreBankingClient,
    useFactory: (): CoreBankingClient => {
      const mode = resolveMode('CORE_BANKING_MODE');
      if (mode !== 'simulated')
        throw new Error(`CORE_BANKING_MODE: no ${mode} core banking provider yet`);
      return new SimulatedCoreBanking();
    },
  },
];
