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
export {
  CreditBureauClient,
  type ActiveLoan,
  type BureauInquiry,
  type CreditReport,
} from './credit-bureau/credit-bureau';
export {
  runCreditBureauConformance,
  type ConformanceSubjects,
} from './credit-bureau/credit-bureau.conformance';
export { ProviderUnavailable, type UnavailableReason } from './provider-unavailable';
