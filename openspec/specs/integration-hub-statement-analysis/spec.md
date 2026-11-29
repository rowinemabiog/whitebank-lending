# integration-hub-statement-analysis Specification

## Purpose

Salary, recurring obligations and cash-flow figures (average daily balance, returned items) from an applicant's uploaded bank statements, from a statement analysis provider, for the rest of lending through one standard contract that any provider can serve. It also covers the simulated provider and its synthetic personas, provider-unavailable handling, the provider-mode rules for the statement analysis adapter, and its conformance suite. The officer uses the analysis to confirm income on a referred case (F2).

## Requirements

### Requirement: Statement analysis result (LND-DOC-007)

The system SHALL give other modules, through one standard contract (LND-IH-001), a statement analysis result for an applicant reference and uploaded bank statement files: either no analysis, or the average monthly salary credit, months covered, months with a salary credit, recurring obligations, average daily balance (may be negative) and returned items. Money is exact to the centavo.

#### Scenario: Unknown reference returns no analysis

- **GIVEN** statement analysis runs in simulated mode, and no synthetic persona has reference `SYN-NOBODY`
- **WHEN** a module asks to analyse one uploaded statement for `SYN-NOBODY`
- **THEN** the result is no analysis, labelled `simulated`, not an error

### Requirement: Statement analysis results are labelled with their provider mode (LND-IH-008)

The system SHALL label every statement analysis result, analysed or not, with the provider mode that produced it (`simulated`, `sandbox` or `live`).

#### Scenario: F2 thin-file persona returns salary over 3 of 3 months, labelled simulated

- **GIVEN** no statement analysis provider mode is configured, outside production
- **WHEN** a module asks to analyse 3 uploaded statements for `SYN-F2-THIN`
- **THEN** the result is analysed, labelled `simulated`, with average monthly salary credit 54800.00 in 3 of 3 months covered, one recurring obligation of 6000.00, average daily balance 18450.00 and 0 returned items

### Requirement: Simulated statement analysis personas (LND-IH-007)

The simulated statement analysis provider SHALL use synthetic data only, ignore the file contents and answer deterministically by persona reference: `SYN-F2-THIN` returns the analysis above, `SYN-OUTAGE` fails as an outage, `SYN-TIMEOUT` never answers and `SYN-MALFORMED` returns a reply that breaks the result contract. Every other reference returns no analysis.

#### Scenario: Statement analysis outage persona returns provider unavailable within the timeout

- **GIVEN** statement analysis runs in simulated mode with a statement analysis timeout of 200 ms
- **WHEN** a module asks to analyse statements for `SYN-OUTAGE`
- **THEN** the request fails within 200 ms with a provider-unavailable error for statement analysis, with reason `outage`

#### Scenario: Malformed statement analysis reply returns provider unavailable without a crash

- **GIVEN** statement analysis runs in simulated mode
- **WHEN** a module asks to analyse statements for `SYN-MALFORMED`
- **THEN** the request fails with a provider-unavailable error for statement analysis, with reason `malformed`
- **AND** the API keeps serving: a following request for `SYN-F2-THIN` returns analysed

### Requirement: Statement analysis failures become provider unavailable (LND-IH-003)

The system SHALL end every statement analysis request within the configured statement analysis timeout (default 5000 ms). A timeout, a provider failure or a reply that breaks the result contract SHALL fail with a provider-unavailable error that names the category and the reason. The API SHALL refuse to start when the timeout is not a positive whole number of milliseconds.

#### Scenario: Unanswered statement analysis times out as provider unavailable

- **GIVEN** statement analysis runs in simulated mode with a statement analysis timeout of 200 ms
- **WHEN** a module asks to analyse statements for `SYN-TIMEOUT`
- **THEN** the request fails after about 200 ms, and in under 1 second, with a provider-unavailable error for statement analysis, with reason `timeout`

#### Scenario: Invalid statement analysis timeout is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with statement analysis timeout `soon`
- **THEN** startup fails with an error saying the statement analysis timeout must be a positive whole number of milliseconds

### Requirement: Statement analysis provider mode is set in configuration (LND-IH-008)

The statement analysis provider mode SHALL come from deployment configuration and be one of `simulated`, `sandbox` or `live`. Outside production it defaults to `simulated`. The API SHALL refuse to start when the mode is `live` outside production, unset in production, or unknown. It SHALL also refuse while no provider exists for the configured mode (today: `sandbox` and `live`).

#### Scenario: Live statement analysis mode is refused outside production

- **GIVEN** the environment is not production
- **WHEN** the API starts with statement analysis provider mode `live`
- **THEN** startup fails with an error saying live mode is not allowed outside production

#### Scenario: Production requires a statement analysis provider mode

- **GIVEN** the environment is production, and every other provider mode is set
- **WHEN** the API starts with no statement analysis provider mode configured
- **THEN** startup fails with an error saying the statement analysis provider mode must be set

#### Scenario: Unknown statement analysis provider mode is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with statement analysis provider mode `mock`
- **THEN** startup fails with an error naming the allowed modes

#### Scenario: Statement analysis mode without a provider is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with statement analysis provider mode `sandbox`
- **THEN** startup fails with an error saying there is no sandbox statement analysis provider yet

### Requirement: Statement analysis conformance suite (LND-IH-009)

The system SHALL provide one conformance suite for statement analysis providers. Given a provider, the references it answers as analysed and as no analysis, and the expected mode, the suite SHALL report every way the provider breaks the result contract, the mode label or the expected outcome. A provider SHALL pass it in the automated test suite before it can be enabled.

#### Scenario: Statement analysis conformance suite passes the simulator and fails a broken provider

- **GIVEN** statement analysis runs in simulated mode, and a deliberately broken provider returns unlabelled results, a salary that is not an exact decimal and more months with a salary credit than months covered
- **WHEN** the conformance suite runs against the simulated provider and against the broken provider
- **THEN** it reports no failures for the simulated provider
- **AND** it reports failures for the broken provider
