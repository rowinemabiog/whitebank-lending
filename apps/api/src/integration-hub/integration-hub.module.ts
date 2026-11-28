import { Module } from '@nestjs/common';
import { CoreBankingClient } from './core-banking/core-banking';
import { coreBankingProviders } from './core-banking/core-banking.providers';
import { CreditBureauClient } from './credit-bureau/credit-bureau';
import { creditBureauProviders } from './credit-bureau/credit-bureau.providers';
import { AmlClient } from './aml/aml';
import { amlProviders } from './aml/aml.providers';
import { FraudClient } from './fraud/fraud';
import { fraudProviders } from './fraud/fraud.providers';
import { KycClient } from './kyc/kyc';
import { kycProviders } from './kyc/kyc.providers';

@Module({
  providers: [
    ...coreBankingProviders,
    ...creditBureauProviders,
    ...kycProviders,
    ...amlProviders,
    ...fraudProviders,
  ],
  exports: [CoreBankingClient, CreditBureauClient, KycClient, AmlClient, FraudClient],
})
export class IntegrationHubModule {}
