## ADDED Requirements

### Requirement: Loan account creation in core (LND-BKG-002)

The system SHALL let other modules ask core banking to create a loan account from an idempotency key, a borrower reference, a core product code, a principal, a tenor in months, a nominal annual rate in percent and a settlement account. The result SHALL hold the core loan reference and the provider mode that produced it. The same key SHALL always return the same loan reference, and different keys SHALL return different references.

#### Scenario: Creating a loan account is idempotent by key

- **GIVEN** core banking runs in simulated mode
- **WHEN** a module asks core to create a loan account for borrower `SYN-F1-PRIME`, product `SIM-PL`, 150000.00 over 24 months at 14.40 percent a year with settlement account `SYN-ACCT-F1-0001`, twice with key `core-test-1` and once with key `core-test-2`
- **THEN** both `core-test-1` results have the same loan reference, which starts with `SIM-LN-`, and provider mode `simulated`
- **AND** the `core-test-2` result has a different loan reference

### Requirement: Disbursement from core (LND-BKG-003)

The system SHALL let other modules ask core banking to disburse an amount from a loan account to a deposit account, with an idempotency key. The result SHALL hold the disbursement reference and the provider mode that produced it. The same key SHALL always return the same disbursement reference, and different keys SHALL return different references.

#### Scenario: Disbursing is idempotent by key

- **GIVEN** core banking runs in simulated mode, and a loan account was created with key `core-test-1`
- **WHEN** a module asks core to disburse 150000.00 from that loan account to `SYN-ACCT-F1-0001`, twice with key `dsb-test-1` and once with key `dsb-test-2`
- **THEN** both `dsb-test-1` results have the same disbursement reference, which starts with `SIM-DSB-`, and provider mode `simulated`
- **AND** the `dsb-test-2` result has a different disbursement reference

### Requirement: Simulated outage on loan account creation (LND-IH-007)

The simulated core provider SHALL fail every loan account creation whose settlement account is the reserved synthetic account `SYN-ACCT-OUTAGE` with the core-unavailable error, and SHALL create nothing.

#### Scenario: Simulated outage on account creation raises core unavailable

- **GIVEN** core banking runs in simulated mode
- **WHEN** a module asks core to create a loan account for product `SIM-PL`, 150000.00 over 24 months at 14.40 percent a year with settlement account `SYN-ACCT-OUTAGE`
- **THEN** the request fails with a core-unavailable error
