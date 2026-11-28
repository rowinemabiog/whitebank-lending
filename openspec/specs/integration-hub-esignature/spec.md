# integration-hub-esignature Specification

## Purpose

Borrower e-signature for the rest of lending, through one standard contract that any e-signature provider can serve: send documents to a borrower as an envelope, record the signature, and return an audit certificate listing every document by its SHA-256 hash. It also covers the simulated provider and its synthetic personas, provider-unavailable handling, the provider-mode rules and a conformance suite.

## Requirements

### Requirement: Borrower e-signature with audit certificate (LND-DOC-005)

The system SHALL let other modules send one or more documents to a borrower for signature as an envelope, and then record the borrower's signature on that envelope. Signing SHALL return an audit certificate that names the envelope, the signer reference and the signing time, and lists every document in the envelope by name with the SHA-256 hash of its content. Signing an envelope that is already signed SHALL return the same certificate.

#### Scenario: Signing returns a certificate covering every document hash, labelled simulated

- **GIVEN** no e-signature provider mode is configured, outside production
- **WHEN** a module creates an envelope for signer `SYN-F1-PRIME` with two documents, `disclosure-statement.pdf` and `loan-agreement.pdf`, and signs it as `SYN-F1-PRIME`
- **THEN** the envelope and the certificate are each labelled `simulated`
- **AND** the certificate names the envelope, signer `SYN-F1-PRIME` and a signing time
- **AND** it lists both documents by name, each with the SHA-256 hash of the content that was sent

#### Scenario: Signing twice returns the same certificate

- **GIVEN** the e-signature provider runs in simulated mode, and an envelope for `SYN-F1-PRIME` is already signed
- **WHEN** a module signs it again as `SYN-F1-PRIME`
- **THEN** it gets the same certificate, with the same signing time

### Requirement: Signing is refused for an unknown envelope or signer (LND-DOC-005)

The system SHALL refuse to sign an envelope it does not know, or an envelope for a signer who is not on it, with an envelope-not-found error. This error SHALL NOT be reported as the provider being unavailable.

#### Scenario: Unknown envelope is refused

- **GIVEN** the e-signature provider runs in simulated mode
- **WHEN** a module signs an envelope id that was never created
- **THEN** the request fails with an envelope-not-found error, not a provider-unavailable error

#### Scenario: Signer not on the envelope is refused

- **GIVEN** the e-signature provider runs in simulated mode, and an envelope exists for signer `SYN-F1-PRIME`
- **WHEN** a module signs that envelope as `SYN-NOBODY`
- **THEN** the request fails with an envelope-not-found error
- **AND** the envelope can still be signed as `SYN-F1-PRIME`

### Requirement: Simulated e-signature personas (LND-IH-007)

The simulated e-signature provider SHALL use synthetic data only and behave deterministically by synthetic signer reference, for both creating and signing an envelope: `SYN-OUTAGE` fails as an outage, `SYN-TIMEOUT` never answers and `SYN-MALFORMED` breaks the contract. Any other signer reference signs normally. Every envelope and certificate it returns SHALL be labelled `simulated` (LND-IH-008).

#### Scenario: Outage persona returns provider unavailable for e-signature

- **GIVEN** the e-signature provider runs in simulated mode with a timeout of 200 ms
- **WHEN** a module creates an envelope for signer `SYN-OUTAGE`, and signs an envelope as `SYN-OUTAGE`
- **THEN** each request fails within 200 ms with a provider-unavailable error naming category `esignature`, with reason `outage`

#### Scenario: Malformed e-signature reply returns provider unavailable without a crash

- **GIVEN** the e-signature provider runs in simulated mode
- **WHEN** a module creates an envelope for signer `SYN-MALFORMED`, and signs an envelope as `SYN-MALFORMED`
- **THEN** each request fails with a provider-unavailable error naming category `esignature`, with reason `malformed`
- **AND** the API keeps serving: a following envelope for `SYN-F1-PRIME` is created and signed

### Requirement: E-signature failures become provider unavailable (LND-IH-003)

The system SHALL end every e-signature request within the configured e-signature timeout (default 5000 ms). A timeout, a provider failure or a reply that breaks the e-signature contract SHALL fail with a provider-unavailable error that names category `esignature` and the reason, so callers can fall back. The API SHALL refuse to start when the e-signature timeout is not a positive whole number of milliseconds.

#### Scenario: Unanswered e-signature request times out as provider unavailable

- **GIVEN** the e-signature provider runs in simulated mode with a timeout of 200 ms
- **WHEN** a module creates an envelope for signer `SYN-TIMEOUT`, and signs an envelope as `SYN-TIMEOUT`
- **THEN** each request fails after about 200 ms, and in under 1 second, with a provider-unavailable error naming category `esignature`, with reason `timeout`

#### Scenario: Invalid e-signature timeout is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with the e-signature timeout set to `soon`
- **THEN** startup fails with an error saying that timeout must be a positive whole number of milliseconds

### Requirement: E-signature provider mode is set in configuration (LND-IH-008)

The e-signature provider mode SHALL come from deployment configuration and be one of `simulated`, `sandbox` or `live`. Outside production it defaults to `simulated`. The API SHALL refuse to start when it is `live` outside production, unset in production, or unknown. It SHALL also refuse while no provider exists for the configured mode (today: `sandbox` and `live`).

#### Scenario: Live e-signature mode is refused outside production

- **GIVEN** the environment is not production
- **WHEN** the API starts with the e-signature provider mode set to `live`
- **THEN** startup fails with an error saying live mode is not allowed outside production

#### Scenario: Production requires the e-signature provider mode

- **GIVEN** the environment is production, and every other provider mode is set
- **WHEN** the API starts with no e-signature provider mode configured
- **THEN** startup fails with an error saying that provider mode must be set

#### Scenario: Unknown e-signature provider mode is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with the e-signature provider mode set to `mock`
- **THEN** startup fails with an error naming the allowed modes

#### Scenario: E-signature mode without a provider is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with the e-signature provider mode set to `sandbox`
- **THEN** startup fails with an error saying there is no sandbox e-signature provider yet

### Requirement: E-signature conformance suite (LND-IH-009)

The system SHALL provide a conformance suite for e-signature providers. Given a provider, a signer reference and the expected mode, it SHALL report every way the provider breaks the contract or the mode label, including wrong document hashes, and an unknown envelope or a signer not on the envelope that is not refused. A provider SHALL pass it in the automated test suite before it can be enabled.

#### Scenario: E-signature conformance suite passes the simulator and fails a broken provider

- **GIVEN** the e-signature provider runs in simulated mode, and a deliberately broken provider returns unlabelled certificates with wrong document hashes and signs any envelope for any signer
- **WHEN** the conformance suite runs against the simulated provider and against the broken provider
- **THEN** it reports no failures for the simulated provider
- **AND** it reports failures for the broken provider
