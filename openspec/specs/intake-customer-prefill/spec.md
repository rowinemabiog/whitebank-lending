# intake-customer-prefill Specification

## Purpose

Lets the WhiteBank mobile and web apps pre-fill an existing customer's application from core banking, and links a submitted application to its core customer, recording the KYC status, the core provider mode and which fields came from core.

## Requirements

### Requirement: Pre-fill from core (LND-INT-002)

The system SHALL return to a channel client what core banking knows about an existing customer, given the customer's CIF: full name, birth date, KYC status (`verified`, `expired` or `none`) and deposit accounts, each with its account reference and type (`savings` or `current`). The response SHALL be labelled with the core provider mode that produced it (LND-IH-008) and SHALL hold no balances.

#### Scenario: Known CIF returns the profile labelled simulated

- **GIVEN** core banking runs in simulated mode, core knows CIF `SYN-F1-PRIME` as `Synthetic Prime Borrower` born `1988-04-12` with KYC `verified`, savings account `SYN-ACCT-F1-0001` and current account `SYN-ACCT-F1-0002`, and a channel client of this tenant holds a valid token
- **WHEN** the client asks for the pre-fill of CIF `SYN-F1-PRIME`
- **THEN** the response is 200 with provider mode `simulated`, CIF `SYN-F1-PRIME`, full name `Synthetic Prime Borrower`, birth date `1988-04-12`, KYC status `verified` and exactly those two deposit accounts, and no balance

### Requirement: Pre-fill of an unknown or malformed CIF (LND-INT-002)

A pre-fill request for a CIF core does not know SHALL get 404 problem details. A CIF that is not 1 to 64 letters, digits, `-` or `_` SHALL get 400 problem details.

#### Scenario: Unknown CIF returns 404

- **GIVEN** core banking runs in simulated mode, core does not know CIF `SYN-NOT-A-CUSTOMER`, and a channel client of this tenant holds a valid token
- **WHEN** the client asks for the pre-fill of CIF `SYN-NOT-A-CUSTOMER`
- **THEN** the response is 404 problem details

#### Scenario: Malformed CIF is rejected

- **GIVEN** a channel client of this tenant holds a valid token
- **WHEN** the client asks for the pre-fill of CIF `SYN F1;`
- **THEN** the response is 400 problem details

### Requirement: Core outage during pre-fill (LND-INT-002)

When core banking is unavailable, the pre-fill request and a submission that names a CIF SHALL get 503 problem details. The submission SHALL store nothing and publish nothing.

#### Scenario: Pre-fill during a core outage returns 503

- **GIVEN** core banking runs in simulated mode, where CIF `SYN-OUTAGE` always fails as core unavailable, and a channel client of this tenant holds a valid token
- **WHEN** the client asks for the pre-fill of CIF `SYN-OUTAGE`
- **THEN** the response is 503 problem details

#### Scenario: Submission with a CIF during a core outage returns 503

- **GIVEN** core banking runs in simulated mode, where CIF `SYN-OUTAGE` always fails as core unavailable, and a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with CIF `SYN-OUTAGE`
- **THEN** the response is 503 problem details, no application is stored and no `ApplicationSubmitted` is published

### Requirement: Application linked to its core customer (LND-INT-002)

A submission MAY name the borrower's CIF. The system SHALL then look the CIF up in core banking when the application is submitted, and SHALL store the core customer id, the KYC status core reported, the core provider mode that answered the lookup (LND-IH-008), and which of the applicant's full name, birth date and disbursement account were taken from core. The application read SHALL show all four.

#### Scenario: Application with a CIF stores the core link

- **GIVEN** core banking runs in simulated mode, core knows CIF `SYN-F1-PRIME` as `Synthetic Prime Borrower` born `1988-04-12` with KYC `verified` and deposit account `SYN-ACCT-F1-0001`, and a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with CIF `SYN-F1-PRIME`, applicant `Synthetic Prime Borrower` born `1988-04-12` and disbursement account `SYN-ACCT-F1-0001`, then reads it
- **THEN** the submission is 201, and both it and the read show core customer id `SYN-F1-PRIME`, KYC status `verified`, core provider mode `simulated`, and full name, birth date and disbursement account as taken from core

#### Scenario: Another tenant's client cannot read the core link

- **GIVEN** a channel client of this tenant submitted an application with CIF `SYN-F1-PRIME` for customer reference `SYN-CUST-001`
- **WHEN** a channel client of another tenant reads that application id for `SYN-CUST-001`
- **THEN** the response is 404 problem details

### Requirement: Application without a CIF (LND-INT-002)

A submission without a CIF SHALL be stored with no core customer id, no KYC status, no core provider mode and no fields taken from core.

#### Scenario: New-to-bank application without a CIF is unchanged

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with no CIF, then reads it
- **THEN** the submission is 201, and both it and the read show no core customer id, no KYC status, no core provider mode and no fields taken from core

### Requirement: Fields taken from core (LND-INT-002)

A field SHALL count as taken from core only when its submitted value equals core's: the same full name, the same birth date, or a disbursement account that is one of the customer's deposit accounts.

#### Scenario: A field the borrower changed is not marked as from core

- **GIVEN** core banking runs in simulated mode, core knows CIF `SYN-F1-PRIME` as `Synthetic Prime Borrower` born `1988-04-12` with deposit accounts `SYN-ACCT-F1-0001` and `SYN-ACCT-F1-0002`, and a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with CIF `SYN-F1-PRIME`, applicant `Synthetic Prime B. Borrower` born `1988-04-12` and disbursement account `SYN-ACCT-0001`
- **THEN** the response is 201 with core customer id `SYN-F1-PRIME` and only the birth date as taken from core

### Requirement: Unknown CIF on submission (LND-INT-002)

A submission naming a CIF core does not know SHALL get 422 problem details naming `cif`, storing nothing and publishing nothing.

#### Scenario: Unknown CIF on submission is rejected

- **GIVEN** core banking runs in simulated mode, core does not know CIF `SYN-NOT-A-CUSTOMER`, and a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with CIF `SYN-NOT-A-CUSTOMER`
- **THEN** the response is 422 problem details whose detail names `cif`, no application is stored and no `ApplicationSubmitted` is published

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
