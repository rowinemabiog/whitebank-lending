# integration-hub-core-banking Specification

## Purpose

Loan quotes calculated by core banking for the rest of lending, so offers and disclosures show the figures core will book, and the loan account creation and disbursement that booking runs, each idempotent by key. It also covers the simulated core provider and the provider-mode rules for the core adapter.

## Requirements

### Requirement: Quote from core banking (LND-INT-004)

The system SHALL give other modules a loan quote from core banking for a core product code, a principal, a tenor in months and a nominal annual rate in percent. A quote holds the regular installment, total interest, total repayable, the effective interest rate (percent a year, 2 decimals) and one numbered schedule line per month. Each line holds its installment, principal, interest and remaining balance. Amounts are exact to the centavo, and principal lines sum to the principal.

#### Scenario: Add-on quote matches the hand-checked fixture

- **GIVEN** core banking runs in simulated mode, and core product `SIM-PL` uses add-on interest
- **WHEN** a module asks for a quote of 150000.00 over 24 months at 14.40 percent a year for `SIM-PL`
- **THEN** the installment is 8050.00, total interest 43200.00, total repayable 193200.00 and the effective interest rate 28.81
- **AND** each of the 24 schedule lines has installment 8050.00, principal 6250.00 and interest 1800.00, and line 24 leaves a balance of 0.00

#### Scenario: Annuity quote matches the hand-checked fixture

- **GIVEN** core banking runs in simulated mode, and core product `SIM-HL` uses a diminishing-balance annuity
- **WHEN** a module asks for a quote of 150000.00 over 24 months at 12.00 percent a year for `SIM-HL`
- **THEN** the installment is 7061.02, total interest 19464.49, total repayable 169464.49 and the effective interest rate 12.68
- **AND** line 1 has principal 5561.02, interest 1500.00 and balance 144438.98, and line 24 has installment 7061.03, principal 6991.12, interest 69.91 and balance 0.00

#### Scenario: Unknown core product is rejected

- **GIVEN** core banking runs in simulated mode, and core has no product `SIM-NONE`
- **WHEN** a module asks for a quote of 150000.00 over 24 months at 14.40 percent a year for `SIM-NONE`
- **THEN** the request fails with a core-product-not-found error that names `SIM-NONE`

### Requirement: Simulated core outage (LND-IH-007)

The simulated core provider SHALL use synthetic data only and SHALL fail every quote for the reserved synthetic product `SIM-OUTAGE` with a core-unavailable error. Callers SHALL be able to tell that error apart from other failures, so they can fall back (for example, refer to a human).

#### Scenario: Simulated outage raises core unavailable

- **GIVEN** core banking runs in simulated mode
- **WHEN** a module asks for a quote of 150000.00 over 24 months at 14.40 percent a year for `SIM-OUTAGE`
- **THEN** the request fails with a core-unavailable error

### Requirement: Quotes are labelled with their provider mode (LND-IH-008)

The system SHALL label every quote with the provider mode that produced it (`simulated`, `sandbox` or `live`), so the UI, the decision record and the audit log can show that it was not produced by the live core.

#### Scenario: Simulated quote is labelled simulated

- **GIVEN** no core banking provider mode is configured, outside production
- **WHEN** a module asks for a quote of 150000.00 over 24 months at 14.40 percent a year for `SIM-PL`
- **THEN** the quote's provider mode is `simulated`

### Requirement: Provider mode is set in configuration (LND-IH-008)

The core banking provider mode SHALL come from deployment configuration and be one of `simulated`, `sandbox` or `live`. Outside production it defaults to `simulated`. The API SHALL refuse to start when the mode is `live` outside production, unset in production, or unknown. It SHALL also refuse while no provider exists for the configured mode (today: `sandbox` and `live`).

#### Scenario: Live mode is refused outside production

- **GIVEN** the environment is not production
- **WHEN** the API starts with core banking provider mode `live`
- **THEN** startup fails with an error saying live mode is not allowed outside production

#### Scenario: Production requires a provider mode

- **GIVEN** the environment is production
- **WHEN** the API starts with no core banking provider mode configured
- **THEN** startup fails with an error saying the provider mode must be set

#### Scenario: Unknown provider mode is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with core banking provider mode `mock`
- **THEN** startup fails with an error naming the allowed modes

#### Scenario: Mode without a provider is refused

- **GIVEN** the environment is not production
- **WHEN** the API starts with core banking provider mode `sandbox`
- **THEN** startup fails with an error saying there is no sandbox core banking provider yet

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

### Requirement: Loan account creation returns core's schedule (LND-BKG-002)

A loan account creation request SHALL also carry a value date, and its result SHALL hold the repayment schedule core generated: one numbered line per month with its due date, principal, interest and total, exact to the centavo, whose principal lines sum to the principal.

#### Scenario: Creating a loan account returns core's schedule

- **GIVEN** core banking runs in simulated mode
- **WHEN** a module asks core to create a loan account for product `SIM-PL`, 150000.00 over 24 months at 14.40 percent a year with settlement account `SYN-ACCT-F1-0001` and value date 2026-01-31
- **THEN** the result has 24 schedule lines numbered 1 to 24, each with principal 6250.00, interest 1800.00 and total 8050.00, and the principal lines sum to 150000.00
- **AND** each line's principal, interest and total equal the same-numbered line of a quote of 150000.00 over 24 months at 14.40 percent a year for `SIM-PL`
- **AND** line 1 is due 2026-03-02 and line 24 is due 2028-01-31

### Requirement: Simulated schedule due dates are business days (LND-BKG-002)

The simulated core provider SHALL set line k's due date k months after the value date, on the month's last day when that day does not exist, then roll it forward past Saturdays, Sundays and the fixed-date Philippine regular holidays (1 January, 9 April, 1 May, 12 June, 30 November, 25 December, 30 December).

#### Scenario: A due date on a weekend rolls to Monday

- **GIVEN** core banking runs in simulated mode
- **WHEN** a module asks core to create a loan account for product `SIM-PL`, 150000.00 over 24 months at 14.40 percent a year with value date 2026-01-31
- **THEN** line 1 is due 2026-03-02, because 2026-02-28 is a Saturday

#### Scenario: A due date on a holiday rolls to the next business day

- **GIVEN** core banking runs in simulated mode
- **WHEN** a module asks core to create a loan account for product `SIM-PL`, 150000.00 over 24 months at 14.40 percent a year with value date 2026-05-12
- **THEN** line 1 is due 2026-06-15, because 2026-06-12 is Independence Day and 2026-06-13 and 2026-06-14 are a weekend
