## ADDED Requirements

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
