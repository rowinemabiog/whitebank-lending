// Public surface of integration-hub. Other modules import only from here (ADR-0001 R2).
export { IntegrationHubModule } from './integration-hub.module';
export {
  CoreBankingClient,
  CoreProductNotFound,
  CoreUnavailable,
  type CoreCustomer,
  type DepositAccount,
  type Disbursement,
  type DisbursementRequest,
  type KycStatus,
  type LoanAccount,
  type LoanAccountRequest,
  type ProviderMode,
  type Quote,
  type QuoteLine,
  type ScheduleLine,
} from './core-banking/core-banking';
export {
  simulatedCoreEnabled,
  syntheticCoreCustomers,
} from './core-banking/simulated-core-banking';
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
export { KycClient, type KycInquiry, type KycResult } from './kyc/kyc';
export { runKycConformance, type KycSubjects } from './kyc/kyc.conformance';
export { AmlClient, type AmlInquiry, type AmlMatch, type AmlResult } from './aml/aml';
export { runAmlConformance, type AmlSubjects } from './aml/aml.conformance';
export {
  FraudClient,
  type FraudAssessment,
  type FraudInquiry,
  type FraudSignal,
} from './fraud/fraud';
export { runFraudConformance, type FraudSubjects } from './fraud/fraud.conformance';
export {
  IncomeVerificationClient,
  type IncomeInquiry,
  type IncomeSource,
  type IncomeVerification,
} from './income-verification/income-verification';
export {
  runIncomeVerificationConformance,
  type IncomeConformanceSubjects,
} from './income-verification/income-verification.conformance';
export {
  EnvelopeNotFound,
  EsignatureClient,
  type Envelope,
  type EnvelopeRequest,
  type EsignDocument,
  type EsignSigner,
  type SignatureCertificate,
  type SignedDocument,
} from './esignature/esignature';
export {
  runEsignatureConformance,
  type EsignatureSubjects,
} from './esignature/esignature.conformance';
export {
  StatementAnalysisClient,
  type RecurringObligation,
  type StatementAnalysis,
  type StatementFile,
  type StatementInquiry,
} from './statement-analysis/statement-analysis';
export {
  runStatementAnalysisConformance,
  type StatementAnalysisSubjects,
} from './statement-analysis/statement-analysis.conformance';
export { ProviderUnavailable, type UnavailableReason } from './provider-unavailable';
export { configuredMode } from './provider-mode';
