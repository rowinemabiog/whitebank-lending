# integration-hub-screening-checks Specification

## Purpose

Identity verification (eKYC with liveness), AML and sanctions screening, and fraud risk assessment for the rest of lending, each through one standard contract that any provider of that category can serve. It also covers the simulated providers and their synthetic personas, provider-unavailable handling, the provider-mode rules for the three adapters, and a conformance suite per category.

## Requirements

### Requirement: Identity verification result (LND-IH-001)

The system SHALL give other modules an identity verification (eKYC) result for a subject reference. A result is a pass or a fail, with a separate liveness result (pass or fail) and a list of reasons. A pass SHALL have a passed liveness check and no reasons. A fail SHALL have at least one reason.

#### Scenario: KYC-fail persona fails identity verification with reasons

- **GIVEN** the KYC provider runs in simulated mode
- **WHEN** a module asks for the identity verification of `SYN-KYC-FAIL`
- **THEN** the result is a fail labelled `simulated` with liveness failed
- **AND** it gives the reasons `face-mismatch` and `liveness-failed`

### Requirement: Sanctions screening result (LND-CMP-005)

The system SHALL give other modules an AML and sanctions screening result for a subject reference. A result is either clear or a match. A match SHALL list one or more matched entries, each with the list name and a summary of the match.

#### Scenario: Sanctions persona returns an AML match with list and summary

- **GIVEN** the AML provider runs in simulated mode
- **WHEN** a module asks for the AML screening of `SYN-F6-SANCTIONS`
- **THEN** the result is a match labelled `simulated`
- **AND** it lists one entry with list name `OFAC SDN (simulated)` and summary `94% name match (synthetic)`

### Requirement: Fraud risk assessment (LND-IH-001)

The system SHALL give other modules a fraud risk assessment for a subject reference. An assessment has a risk level (low, medium or high) and a list of fraud signals, each with a code and a description. A medium or high assessment SHALL have at least one signal.

#### Scenario: Fraud persona returns high risk with signals

- **GIVEN** the fraud provider runs in simulated mode
- **WHEN** a module asks for the fraud assessment of `SYN-FRAUD-HIGH`
- **THEN** the assessment is high risk labelled `simulated`
- **AND** it gives the signals `velocity` and `duplicate-identity`, each with a description

### Requirement: Screening results are labelled with their provider mode (LND-IH-008)

The system SHALL label every KYC result, AML screening result and fraud assessment with the provider mode that produced it (`simulated`, `sandbox` or `live`), so the UI, the decision record and the audit log can show that it did not come from a live provider.

#### Scenario: Prime persona passes all three screening checks, labelled simulated

- **GIVEN** no KYC, AML or fraud provider mode is configured, outside production
- **WHEN** a module asks for the identity verification, AML screening and fraud assessment of `SYN-F1-PRIME`
- **THEN** the KYC result is a pass with liveness passed and no reasons, labelled `simulated`
- **AND** the AML result is clear, labelled `simulated`
- **AND** the fraud assessment is low risk with no signals, labelled `simulated`

### Requirement: Simulated screening personas (LND-IH-007)

The simulated KYC, AML and fraud providers SHALL use synthetic data only and answer deterministically by synthetic persona reference. In every category, `SYN-OUTAGE` fails as an outage, `SYN-TIMEOUT` never answers and `SYN-MALFORMED` breaks the contract. A reference with no persona behaviour for a category gets its neutral answer: a KYC pass, an AML clear or a low fraud risk with no signals.

#### Scenario: Unknown reference passes every screening check

- **GIVEN** the KYC, AML and fraud providers run in simulated mode, and no synthetic persona has reference `SYN-NOBODY`
- **WHEN** a module asks for the identity verification, AML screening and fraud assessment of `SYN-NOBODY`
- **THEN** the KYC result is a pass, the AML result is clear and the fraud assessment is low risk with no signals, each labelled `simulated`, not an error

#### Scenario: Outage persona returns provider unavailable in each screening category

- **GIVEN** the KYC, AML and fraud providers run in simulated mode, each with a timeout of 200 ms
- **WHEN** a module asks for the identity verification, AML screening and fraud assessment of `SYN-OUTAGE`
- **THEN** each request fails within 200 ms with a provider-unavailable error naming its category (`kyc`, `aml` or `fraud`), with reason `outage`

#### Scenario: Malformed screening reply returns provider unavailable without a crash

- **GIVEN** the KYC, AML and fraud providers run in simulated mode
- **WHEN** a module asks for the identity verification, AML screening and fraud assessment of `SYN-MALFORMED`
- **THEN** each request fails with a provider-unavailable error naming its category, with reason `malformed`
- **AND** the API keeps serving: following requests for `SYN-F1-PRIME` in each category succeed

### Requirement: Screening failures become provider unavailable (LND-IH-003)

The system SHALL end every KYC, AML and fraud request within that category's configured timeout (default 5000 ms). A timeout, a provider failure or a reply that breaks the category's contract SHALL fail with a provider-unavailable error that names the category and the reason, so callers can fall back (for example, refer to a human). The API SHALL refuse to start when a category's timeout is not a positive whole number of milliseconds.

#### Scenario: Unanswered screening check times out as provider unavailable

- **GIVEN** the KYC, AML and fraud providers run in simulated mode, each with a timeout of 200 ms
- **WHEN** a module asks for the identity verification, AML screening and fraud assessment of `SYN-TIMEOUT`
- **THEN** each request fails after about 200 ms, and in under 1 second, with a provider-unavailable error naming its category, with reason `timeout`

#### Scenario: Invalid screening timeout is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with the KYC, AML or fraud timeout set to `soon`
- **THEN** startup fails with an error saying that timeout must be a positive whole number of milliseconds

### Requirement: Screening provider modes are set in configuration (LND-IH-008)

The KYC, AML and fraud provider modes SHALL each come from deployment configuration and be one of `simulated`, `sandbox` or `live`. Outside production each defaults to `simulated`. The API SHALL refuse to start when any of them is `live` outside production, unset in production, or unknown. It SHALL also refuse while no provider exists for the configured mode (today: `sandbox` and `live`).

#### Scenario: Live screening mode is refused outside production

- **GIVEN** the environment is not production
- **WHEN** the API starts with the KYC, AML or fraud provider mode set to `live`
- **THEN** startup fails with an error saying live mode is not allowed outside production

#### Scenario: Production requires each screening provider mode

- **GIVEN** the environment is production, and every other provider mode is set
- **WHEN** the API starts with no KYC, AML or fraud provider mode configured
- **THEN** startup fails with an error saying that provider mode must be set

#### Scenario: Unknown screening provider mode is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with the KYC, AML or fraud provider mode set to `mock`
- **THEN** startup fails with an error naming the allowed modes

#### Scenario: Screening mode without a provider is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with the KYC, AML or fraud provider mode set to `sandbox`
- **THEN** startup fails with an error saying there is no sandbox provider yet for that category

### Requirement: Screening conformance suites (LND-IH-009)

The system SHALL provide one conformance suite each for KYC, AML and fraud providers. Given a provider, the references it answers for each case (KYC: a pass and a fail; AML: a clear and a match; fraud: a low and a high risk) and the expected mode, each suite SHALL report every way the provider breaks the category's contract, the mode label or the expected answers. A provider SHALL pass its suite in the automated test suite before it can be enabled.

#### Scenario: Screening conformance suites pass the simulators and fail broken providers

- **GIVEN** the KYC, AML and fraud providers run in simulated mode, and a deliberately broken provider for each category returns unlabelled results that break its contract
- **WHEN** each category's conformance suite runs against the simulated provider and against the broken provider
- **THEN** it reports no failures for the simulated provider
- **AND** it reports failures for the broken provider
