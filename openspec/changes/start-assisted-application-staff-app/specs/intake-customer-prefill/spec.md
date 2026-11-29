# Spec Delta

## ADDED Requirements

### Requirement: Staff read a pre-fill (LND-INT-002, LND-INT-005)

Staff with role `branch`, `officer` or `compliance` (read-only, ADR-0006 R4) SHALL read a pre-fill from core with the same response, labelling and errors as a channel client. Staff with any other role SHALL get a 403 problem.

#### Scenario: Officer reads the thin-file customer's pre-fill

- **GIVEN** core banking runs in simulated mode, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user asks for the pre-fill of CIF `SYN-F2-THIN`
- **THEN** the response is 200 with provider mode `simulated`, full name `Synthetic Thin-File Borrower`, birth date `1999-03-08`, KYC status `verified` and one savings account `SYN-ACCT-F2-0001`

#### Scenario: Approver cannot read a pre-fill

- **GIVEN** core banking runs in simulated mode, and a staff user of tenant A with only role `approver` is signed in
- **WHEN** the user asks for the pre-fill of CIF `SYN-F1-PRIME`
- **THEN** the response is a 403 problem

#### Scenario: Compliance reads a pre-fill

- **GIVEN** core banking runs in simulated mode, and a staff user of tenant A with only role `compliance` is signed in
- **WHEN** the user asks for the pre-fill of CIF `SYN-F1-PRIME`
- **THEN** the response is 200 with provider mode `simulated` and full name `Synthetic Prime Borrower`
