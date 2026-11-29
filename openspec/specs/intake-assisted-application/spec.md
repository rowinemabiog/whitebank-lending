# intake-assisted-application Specification

## Purpose

Lets branch staff and loan officers start an application in the staff app on behalf of an existing customer: pick a synthetic customer of the simulated core, pre-fill from core, capture consent, and submit through the same rules and decision pipeline as the WhiteBank apps.

## Requirements

### Requirement: Synthetic customer list (LND-INT-005, LND-IH-008)

`GET /v1/synthetic-customers` SHALL return to `branch` and `officer` staff each customer the simulated core knows, in a fixed order, with its CIF, full name and scenario label. The list SHALL hold synthetic data only.

#### Scenario: Officer lists the synthetic customers

- **GIVEN** core banking runs in simulated mode outside production, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user asks for the synthetic customers
- **THEN** the response is 200 with exactly three customers, in this order: `SYN-F1-PRIME` `Synthetic Prime Borrower` "Prime borrower: auto-approve", `SYN-F2-THIN` `Synthetic Thin-File Borrower` "Thin file: referred", and `SYN-BUREAU-OUTAGE` `Synthetic Outage Borrower` "Bureau outage: manual review"

### Requirement: Synthetic customer list only outside production (LND-IH-008)

The synthetic customer list SHALL answer only when core banking runs in simulated mode and `NODE_ENV` is not `production`. Otherwise it SHALL answer a 404 problem.

#### Scenario: In production the synthetic customer list returns 404

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and `NODE_ENV` is `production`
- **WHEN** the user asks for the synthetic customers
- **THEN** the response is a 404 problem

### Requirement: Staff-assisted submission (LND-INT-005, LND-INT-006)

`POST /v1/assisted-applications` SHALL accept the channel submission without `channel`, with a required `cif`, and apply the same rules as the channel submission. The applicant reference SHALL be the CIF, the channel and each consent's channel `branch`, and the application SHALL record the staff user. It SHALL publish `ApplicationSubmitted` and answer 201 with the application.

#### Scenario: Officer submits an assisted application for the prime customer

- **GIVEN** core banking runs in simulated mode, the tenant's published `PL` product is version 1, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user submits CIF `SYN-F1-PRIME`, `PL`, amount `"150000.00"`, 24 months, declared monthly income `"78000.00"`, purpose `Home renovation`, applicant `Synthetic Prime Borrower` born `1988-04-12`, disbursement account `SYN-ACCT-F1-0001` and all three consents
- **THEN** the response is 201 with applicant reference `SYN-F1-PRIME`, channel `branch`, purpose `Home renovation`, core customer id `SYN-F1-PRIME`, core provider mode `simulated`, full name, birth date and disbursement account as taken from core, and three consents on channel `branch`
- **AND** the new case's first history entry has the officer's display name as actor and action `Application submitted from branch`

#### Scenario: Assisted submission follows the product rules

- **GIVEN** the tenant's published `PL` product allows ₱20,000.00–₱500,000.00, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user submits an otherwise valid assisted application for CIF `SYN-F1-PRIME` with amount `"500000.01"`
- **THEN** the response is 422 problem details whose detail names `amount`, and no application is stored

#### Scenario: Assisted submission without a CIF is rejected

- **GIVEN** a staff user of tenant A with role `officer` is signed in
- **WHEN** the user submits an otherwise valid assisted application with no `cif`
- **THEN** the response is 400 problem details whose errors name `cif`, and no application is stored

#### Scenario: Assisted submission without consent is rejected

- **GIVEN** a staff user of tenant A with role `officer` is signed in
- **WHEN** the user submits an otherwise valid assisted application for CIF `SYN-F1-PRIME` with no consents
- **THEN** the response is 422 problem details whose detail names `credit_check`, `data_processing` and `terms`, and no application is stored

### Requirement: Assisted applications run the same decision pipeline (LND-INT-005)

An assisted application SHALL be decided exactly as a channel application for the same applicant reference. The same customer MAY be submitted any number of times; each submission SHALL become its own application and case.

#### Scenario: Prime customer is auto-approved

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user submits an assisted `PL` application for CIF `SYN-F1-PRIME` for `"150000.00"` over 24 months with declared monthly income `"78000.00"`
- **THEN** the decision is `approved` and the case reaches stage `offer`

#### Scenario: Thin-file customer is referred

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user submits an assisted `PL` application for CIF `SYN-F2-THIN` for `"200000.00"` over 36 months with declared monthly income `"56000.00"`
- **THEN** the decision is `referred` and the case reaches stage `review`

#### Scenario: Bureau outage customer goes to manual review

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user submits an assisted `PL` application for CIF `SYN-BUREAU-OUTAGE` for `"100000.00"` over 12 months with declared monthly income `"60000.00"`
- **THEN** the decision is `referred`, not declined, with a provider-unavailable trigger for `credit-bureau` with reason `outage`, and the case reaches stage `review`

#### Scenario: The same customer can be submitted again

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user submits the same assisted application for CIF `SYN-F1-PRIME` twice
- **THEN** both responses are 201 with different application ids, and the tenant has one case for each

### Requirement: Branch and officer submit for their own tenant (LND-INT-005)

Only staff with role `branch` or `officer` SHALL submit an assisted application, and only they or `compliance` (read-only, ADR-0006 R4) SHALL list synthetic customers; any other role SHALL get a 403 problem. An assisted application SHALL belong to the staff user's tenant only.

#### Scenario: Approver cannot list or submit

- **GIVEN** a staff user of tenant A with only role `approver` is signed in
- **WHEN** the user asks for the synthetic customers, then submits a valid assisted application for CIF `SYN-F1-PRIME`
- **THEN** both responses are 403 problems, and no application is stored

#### Scenario: Compliance can list but not submit

- **GIVEN** core banking runs in simulated mode outside production, and a staff user of tenant A with only role `compliance` is signed in
- **WHEN** the user asks for the synthetic customers, then submits a valid assisted application for CIF `SYN-F1-PRIME`
- **THEN** the list is 200 with the three customers, the submission is a 403 problem, and no application is stored

#### Scenario: Another tenant does not see the assisted application

- **GIVEN** staff users of tenant A and tenant B with role `officer` are signed in
- **WHEN** the tenant A user submits a valid assisted application for CIF `SYN-F1-PRIME`, and the tenant B user lists all cases
- **THEN** tenant B's list has no case for that application, and tenant A's has one

### Requirement: New assisted application screen (LND-INT-005, LND-INT-002, LND-INT-006, LND-IH-008)

The staff `new-app` screen SHALL let `branch` and `officer` staff pick a synthetic customer, see the name, birth date, KYC status and deposit accounts pre-filled read-only from core with the provider mode as a badge, enter product, purpose, amount, tenor and declared income, tick three consents and submit. Success SHALL open the new case; a refusal SHALL show a message in the screen's own words, never the API's field names.

#### Scenario: Officer starts an F1 application from the staff app

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they open All applications, press "New assisted application", pick "Prime borrower: auto-approve", see `Synthetic Prime Borrower` and a "Simulated" badge, enter purpose `Home renovation`, amount 150000, tenor 24 and income 78000, tick the three consents and press "Submit application"
- **THEN** the case screen of `Synthetic Prime Borrower` opens with stage Offer and purpose `Home renovation`

#### Scenario: Thin-file customer opens a referred case

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they submit "Thin file: referred" from the new assisted application screen for amount 200000, tenor 36 and income 56000 with the three consents
- **THEN** the case screen of `Synthetic Thin-File Borrower` opens with stage Review

#### Scenario: Bureau outage customer opens a case in review

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they submit "Bureau outage: manual review" from the new assisted application screen for amount 100000, tenor 12 and income 60000 with the three consents
- **THEN** the case screen of `Synthetic Outage Borrower` opens with stage Review, and its decision shows the credit bureau as unavailable

#### Scenario: Submitting without consent shows the error

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they fill the new assisted application screen for "Prime borrower: auto-approve" without ticking any consent and press "Submit application"
- **THEN** the screen stays open and shows the alert "Tick every consent before submitting."

#### Scenario: Amount outside the product range shows the range in pesos

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they submit "Prime borrower: auto-approve" from the new assisted application screen for amount 500000.01, tenor 24 and income 78000 with the three consents
- **THEN** the screen stays open and shows the alert "Amount must be between ₱20,000 and ₱500,000."

#### Scenario: Approver sees no New assisted application button

- **GIVEN** the seeded `approver` is signed in to the staff app
- **WHEN** they open All applications
- **THEN** there is no "New assisted application" button
