# Spec Delta

## MODIFIED Requirements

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
