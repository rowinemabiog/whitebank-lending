## MODIFIED Requirements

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
