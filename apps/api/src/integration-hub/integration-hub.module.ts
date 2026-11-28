import { Module } from '@nestjs/common';
import { CoreBankingClient } from './core-banking/core-banking';
import { SimulatedCoreBanking } from './core-banking/simulated-core-banking';

// Provider mode is deployment config (LND-IH-008); per-tenant selection is LND-IH-002, deferred.
const coreBankingProvider = {
  provide: CoreBankingClient,
  useFactory: (): CoreBankingClient => {
    const production = process.env.NODE_ENV === 'production';
    const mode = process.env.CORE_BANKING_MODE;
    if (!mode && production) throw new Error('CORE_BANKING_MODE must be set in production');
    if (mode && !['simulated', 'sandbox', 'live'].includes(mode))
      throw new Error('CORE_BANKING_MODE must be one of simulated, sandbox, live');
    if (mode === 'live' && !production)
      throw new Error('CORE_BANKING_MODE: live mode is not allowed outside production');
    if (mode === 'sandbox' || mode === 'live')
      throw new Error(`CORE_BANKING_MODE: no ${mode} core banking provider yet`);
    return new SimulatedCoreBanking();
  },
};

@Module({
  providers: [coreBankingProvider],
  exports: [CoreBankingClient],
})
export class IntegrationHubModule {}
