# integration-hub-credit-bureau Specification

## Purpose

Credit reports from a credit bureau for the rest of lending, through one standard contract that any bureau provider can serve. It also covers the simulated bureau provider and its synthetic personas, provider-unavailable handling, the provider-mode rules for the bureau adapter, and the bureau conformance suite.

## Requirements

### Requirement: Credit report from the bureau (LND-IH-001)

The system SHALL give other modules a credit report for a subject reference. A report is either a no-hit or a hit. A hit holds the bureau score (a whole number from 300 to 850, or none when the file is too thin to score), the active loans (product type, outstanding balance and monthly installment, exact to the centavo) and the worst delinquency in days past due over the last 24 months (0 when never late).

#### Scenario: Unknown reference returns no-hit

- **GIVEN** the credit bureau runs in simulated mode, and no synthetic persona has reference `SYN-NOBODY`
- **WHEN** a module asks for the credit report of `SYN-NOBODY`
- **THEN** the report is a no-hit labelled `simulated`, not an error

#### Scenario: Thin-file persona returns a hit without a score

- **GIVEN** the credit bureau runs in simulated mode
- **WHEN** a module asks for the credit report of `SYN-THIN-FILE`
- **THEN** the report is a hit with no score, no active loans and a worst delinquency of 0 days

### Requirement: Reports are labelled with their provider mode (LND-IH-008)

The system SHALL label every credit report, hit or no-hit, with the provider mode that produced it (`simulated`, `sandbox` or `live`), so the UI, the decision record and the audit log can show that it did not come from a live bureau.

#### Scenario: Prime persona returns a report labelled simulated

- **GIVEN** no credit bureau provider mode is configured, outside production
- **WHEN** a module asks for the credit report of `SYN-F1-PRIME`
- **THEN** the report is a hit labelled `simulated` with score 780 and a worst delinquency of 0 days
- **AND** it lists one active personal loan with outstanding balance 85000.00 and monthly installment 4500.00

### Requirement: Simulated bureau personas (LND-IH-007)

The simulated bureau provider SHALL use synthetic data only and answer deterministically by synthetic persona reference: `SYN-F1-PRIME`, `SYN-F6-SANCTIONS`, `SYN-THIN-FILE` and `SYN-F2-THIN` return hits, `SYN-OUTAGE` and `SYN-BUREAU-OUTAGE` fail as an outage, `SYN-TIMEOUT` never answers and `SYN-MALFORMED` returns a reply that breaks the report contract. Every other reference returns a no-hit.

#### Scenario: Outage persona returns provider unavailable within the timeout

- **GIVEN** the credit bureau runs in simulated mode with a bureau timeout of 200 ms
- **WHEN** a module asks for the credit report of `SYN-OUTAGE`
- **THEN** the request fails within 200 ms with a provider-unavailable error for the credit bureau, with reason `outage`

#### Scenario: Bureau outage persona fails only the bureau

- **GIVEN** the credit bureau runs in simulated mode
- **WHEN** a module asks for the credit report of `SYN-BUREAU-OUTAGE`
- **THEN** the request fails with a provider-unavailable error for the credit bureau, with reason `outage`

#### Scenario: Malformed reply returns provider unavailable without a crash

- **GIVEN** the credit bureau runs in simulated mode
- **WHEN** a module asks for the credit report of `SYN-MALFORMED`
- **THEN** the request fails with a provider-unavailable error for the credit bureau, with reason `malformed`
- **AND** the API keeps serving: a following request for `SYN-F1-PRIME` returns a hit

#### Scenario: F2 thin-file persona returns a thin file with one credit card

- **GIVEN** the credit bureau runs in simulated mode
- **WHEN** a module asks for the credit report of `SYN-F2-THIN`
- **THEN** the report is a hit with no score, one active `credit-card` loan with outstanding balance 42000.00 and monthly installment 6000.00, and a worst delinquency of 0 days

### Requirement: Bureau failures become provider unavailable (LND-IH-003)

The system SHALL end every credit report request within the configured bureau timeout (default 5000 ms). A timeout, a provider failure or a reply that breaks the report contract SHALL fail with a provider-unavailable error that names the category and the reason, so callers can fall back (for example, refer to a human). The API SHALL refuse to start when the timeout is not a positive whole number of milliseconds.

#### Scenario: Unanswered pull times out as provider unavailable

- **GIVEN** the credit bureau runs in simulated mode with a bureau timeout of 200 ms
- **WHEN** a module asks for the credit report of `SYN-TIMEOUT`
- **THEN** the request fails after about 200 ms, and in under 1 second, with a provider-unavailable error for the credit bureau, with reason `timeout`

#### Scenario: Invalid bureau timeout is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with bureau timeout `soon`
- **THEN** startup fails with an error saying the bureau timeout must be a positive whole number of milliseconds

### Requirement: Bureau provider mode is set in configuration (LND-IH-008)

The credit bureau provider mode SHALL come from deployment configuration and be one of `simulated`, `sandbox` or `live`. Outside production it defaults to `simulated`. The API SHALL refuse to start when the mode is `live` outside production, unset in production, or unknown. It SHALL also refuse while no provider exists for the configured mode (today: `sandbox` and `live`).

#### Scenario: Live bureau mode is refused outside production

- **GIVEN** the environment is not production
- **WHEN** the API starts with credit bureau provider mode `live`
- **THEN** startup fails with an error saying live mode is not allowed outside production

#### Scenario: Production requires a bureau provider mode

- **GIVEN** the environment is production, and the core banking provider mode is set
- **WHEN** the API starts with no credit bureau provider mode configured
- **THEN** startup fails with an error saying the credit bureau provider mode must be set

#### Scenario: Unknown bureau provider mode is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with credit bureau provider mode `mock`
- **THEN** startup fails with an error naming the allowed modes

#### Scenario: Bureau mode without a provider is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with credit bureau provider mode `sandbox`
- **THEN** startup fails with an error saying there is no sandbox credit bureau provider yet

### Requirement: Bureau conformance suite (LND-IH-009)

The system SHALL provide one conformance suite for credit bureau providers. Given a provider and the references it answers as a hit, a thin file and a no-hit, the suite SHALL report every way the provider breaks the report contract, the mode label or the no-hit rule. A provider SHALL pass it in the automated test suite before it can be enabled.

#### Scenario: Conformance suite passes the simulator and fails a broken provider

- **GIVEN** the credit bureau runs in simulated mode, and a deliberately broken bureau provider returns an out-of-range score, unlabelled reports and amounts that are not exact decimals
- **WHEN** the conformance suite runs against the simulated provider and against the broken provider
- **THEN** it reports no failures for the simulated provider
- **AND** it reports failures for the broken provider
