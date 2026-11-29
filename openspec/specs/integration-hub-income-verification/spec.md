# integration-hub-income-verification Specification

## Purpose

Verified monthly income and employment for an applicant, from an income and employment verification provider, for the rest of lending through one standard contract that any provider can serve. It also covers the simulated provider and its synthetic personas, provider-unavailable handling, the provider-mode rules for the income adapter, and its conformance suite. Decisioning compares the verified figure with the declared one (LND-DEC-006).

## Requirements

### Requirement: Income verification result (LND-IH-001)

The system SHALL give other modules an income verification result for an applicant reference and a declared monthly income. A result is either unverified (no record found) or verified. A verified result holds the verified monthly income (exact to the centavo), the source (`payroll`, `employer` or `government-record`), the employer name and the months of income history (a whole number, at least 1).

#### Scenario: Unknown reference returns unverified

- **GIVEN** income verification runs in simulated mode, and no synthetic persona has reference `SYN-NOBODY`
- **WHEN** a module asks to verify income for `SYN-NOBODY` with declared monthly income 50000.00
- **THEN** the result is unverified, labelled `simulated`, not an error

#### Scenario: No-record persona returns unverified

- **GIVEN** income verification runs in simulated mode
- **WHEN** a module asks to verify income for `SYN-NO-INCOME-RECORD` with declared monthly income 56000.00
- **THEN** the result is unverified, labelled `simulated`

### Requirement: Income results are labelled with their provider mode (LND-IH-008)

The system SHALL label every income verification result, verified or unverified, with the provider mode that produced it (`simulated`, `sandbox` or `live`).

#### Scenario: Prime persona returns verified income equal to declared, labelled simulated

- **GIVEN** no income verification provider mode is configured, outside production
- **WHEN** a module asks to verify income for `SYN-F1-PRIME` with declared monthly income 78000.00
- **THEN** the result is verified, labelled `simulated`, with verified monthly income 78000.00 from `payroll`, employer `Lumen Health Systems` and 72 months of history

### Requirement: Simulated income personas (LND-IH-007)

The simulated income verification provider SHALL use synthetic data only and answer deterministically by persona reference: `SYN-F1-PRIME` and `SYN-F2-THIN` return the declared figure as verified, `SYN-INCOME-MISMATCH` returns 75% of it (rounded down to the centavo), and `SYN-OUTAGE`, `SYN-TIMEOUT` and `SYN-MALFORMED` fail as an outage, a timeout and an off-contract reply. Every other reference returns unverified.

#### Scenario: Mismatch persona returns verified income more than 15% below declared

- **GIVEN** income verification runs in simulated mode
- **WHEN** a module asks to verify income for `SYN-INCOME-MISMATCH` with declared monthly income 85000.00
- **THEN** the result is verified, labelled `simulated`, with verified monthly income 63750.00 from `employer`, employer `Meridian Logistics Inc.` and 18 months of history

#### Scenario: Income outage persona returns provider unavailable within the timeout

- **GIVEN** income verification runs in simulated mode with an income verification timeout of 200 ms
- **WHEN** a module asks to verify income for `SYN-OUTAGE`
- **THEN** the request fails within 200 ms with a provider-unavailable error for income verification, with reason `outage`

#### Scenario: Malformed income reply returns provider unavailable without a crash

- **GIVEN** income verification runs in simulated mode
- **WHEN** a module asks to verify income for `SYN-MALFORMED`
- **THEN** the request fails with a provider-unavailable error for income verification, with reason `malformed`
- **AND** the API keeps serving: a following request for `SYN-F1-PRIME` returns verified

#### Scenario: F2 thin-file persona returns verified income equal to declared

- **GIVEN** income verification runs in simulated mode
- **WHEN** a module asks to verify income for `SYN-F2-THIN` with declared monthly income 56000.00
- **THEN** the result is verified, labelled `simulated`, with verified monthly income 56000.00 from `payroll`, employer `Brightline BPO Services` and 36 months of history

### Requirement: Income verification failures become provider unavailable (LND-IH-003)

The system SHALL end every income verification request within the configured income verification timeout (default 5000 ms). A timeout, a provider failure or a reply that breaks the result contract SHALL fail with a provider-unavailable error that names the category and the reason. The API SHALL refuse to start when the timeout is not a positive whole number of milliseconds.

#### Scenario: Unanswered income verification times out as provider unavailable

- **GIVEN** income verification runs in simulated mode with an income verification timeout of 200 ms
- **WHEN** a module asks to verify income for `SYN-TIMEOUT`
- **THEN** the request fails after about 200 ms, and in under 1 second, with a provider-unavailable error for income verification, with reason `timeout`

#### Scenario: Invalid income verification timeout is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with income verification timeout `soon`
- **THEN** startup fails with an error saying the income verification timeout must be a positive whole number of milliseconds

### Requirement: Income verification provider mode is set in configuration (LND-IH-008)

The income verification provider mode SHALL come from deployment configuration and be one of `simulated`, `sandbox` or `live`. Outside production it defaults to `simulated`. The API SHALL refuse to start when the mode is `live` outside production, unset in production, or unknown. It SHALL also refuse while no provider exists for the configured mode (today: `sandbox` and `live`).

#### Scenario: Live income verification mode is refused outside production

- **GIVEN** the environment is not production
- **WHEN** the API starts with income verification provider mode `live`
- **THEN** startup fails with an error saying live mode is not allowed outside production

#### Scenario: Production requires an income verification provider mode

- **GIVEN** the environment is production, and every other provider mode is set
- **WHEN** the API starts with no income verification provider mode configured
- **THEN** startup fails with an error saying the income verification provider mode must be set

#### Scenario: Unknown income verification provider mode is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with income verification provider mode `mock`
- **THEN** startup fails with an error naming the allowed modes

#### Scenario: Income verification mode without a provider is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with income verification provider mode `sandbox`
- **THEN** startup fails with an error saying there is no sandbox income verification provider yet

### Requirement: Income verification conformance suite (LND-IH-009)

The system SHALL provide one conformance suite for income verification providers. Given a provider, the references it answers as verified and as unverified, and the expected mode, the suite SHALL report every way the provider breaks the result contract, the mode label or the expected outcome. It SHALL NOT require the verified figure to equal the declared one. A provider SHALL pass it in the automated test suite before it can be enabled.

#### Scenario: Income conformance suite passes the simulator and fails a broken provider

- **GIVEN** income verification runs in simulated mode, and a deliberately broken provider returns unlabelled results, income that is not an exact decimal and an unknown source
- **WHEN** the conformance suite runs against the simulated provider and against the broken provider
- **THEN** it reports no failures for the simulated provider
- **AND** it reports failures for the broken provider
