import { Module } from '@nestjs/common';
import { CoreBankingClient } from './core-banking/core-banking';
import { coreBankingProviders } from './core-banking/core-banking.providers';
import { CreditBureauClient } from './credit-bureau/credit-bureau';
import { creditBureauProviders } from './credit-bureau/credit-bureau.providers';

@Module({
  providers: [...coreBankingProviders, ...creditBureauProviders],
  exports: [CoreBankingClient, CreditBureauClient],
})
export class IntegrationHubModule {}
