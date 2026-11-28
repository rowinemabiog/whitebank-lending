// Public surface of integration-hub. Other modules import only from here (ADR-0001 R2).
export { IntegrationHubModule } from './integration-hub.module';
export {
  CoreBankingClient,
  CoreProductNotFound,
  CoreUnavailable,
  type ProviderMode,
  type Quote,
  type QuoteLine,
} from './core-banking/core-banking';
