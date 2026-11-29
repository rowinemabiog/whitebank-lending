# intake-application-submission Specification

## Purpose

How the WhiteBank mobile and web apps submit a loan application for a borrower: checked against the tenant's published product and pinned to its version, stored with explicit, versioned consents, announced to other modules as `ApplicationSubmitted`, and readable only by its own tenant and borrower.

## Requirements

### Requirement: Application submission (LND-INT-001)

The system SHALL accept a loan application (product, amount, tenor, declared monthly income, applicant name and birth date, disbursement account, channel `mobile` or `web`, consents) from a channel app acting for one borrower, whose customer reference becomes the applicant reference. A valid submission SHALL be stored with its submission time, SHALL publish one `ApplicationSubmitted` event for the caller's tenant after it is stored, and SHALL return 201 with the application and its `Location`.

#### Scenario: Valid submission returns the application

- **GIVEN** the tenant's published `PL` product is version 1 with amounts ₱20,000.00–₱500,000.00 and tenors 6–36 months, and a channel client of this tenant acts for customer reference `SYN-CUST-001`
- **WHEN** the client submits `PL`, amount `"150000.00"`, 24 months, declared monthly income `"85000.00"`, applicant `Synthetic Applicant One` born `1990-01-01`, disbursement account `SYN-ACCT-0001`, channel `mobile` and all three required consents
- **THEN** the response is 201 with an application id, a `Location` of `/v1/applications/<id>`, product `PL` version 1, amount `"150000.00"`, income `"85000.00"`, applicant reference `SYN-CUST-001`, channel `mobile` and a submission time

#### Scenario: Submission publishes ApplicationSubmitted

- **GIVEN** a channel client of this tenant acts for customer reference `SYN-CUST-001`, and a subscriber listens for `ApplicationSubmitted`
- **WHEN** the client submits a valid `PL` application for ₱150,000.00 over 24 months on channel `mobile`
- **THEN** the subscriber receives exactly one event for this tenant. Its payload holds the returned application id, product `PL` version 1, amount 150000.00, 24 months, the declared income, applicant reference `SYN-CUST-001`, the display name, the birth date and channel `mobile`

### Requirement: Submission shape validation (LND-INT-001)

The system SHALL reject a submission whose shape is invalid with 400 problem details listing each invalid field, storing nothing and publishing nothing. Amounts and income SHALL be decimal strings with at most 2 decimals; a JSON number, an unknown property, a channel other than `mobile` or `web`, or a birth date that is not a past calendar date is invalid.

#### Scenario: Amount sent as a JSON number is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with amount `150000` as a JSON number
- **THEN** the response is 400 problem details whose errors name `amount`, no application is stored and no `ApplicationSubmitted` is published

#### Scenario: Future birth date is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with a birth date after today
- **THEN** the response is 400 problem details whose errors name `birthDate`, and no application is stored

#### Scenario: Missing applicant is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with no `applicant`
- **THEN** the response is 400 problem details whose errors name `applicant`, and no application is stored

### Requirement: Product rules (LND-INT-001)

The system SHALL check each submission against the latest published version of the named product in the caller's tenant. An unknown product code (including one only another tenant has), an amount outside the product's amount range, a tenor outside its tenor range, or a declared monthly income of zero SHALL get 422 problem details naming the field, storing nothing and publishing nothing.

#### Scenario: Amount outside the product range is rejected

- **GIVEN** the tenant's published `PL` product allows ₱20,000.00–₱500,000.00
- **WHEN** a channel client submits an otherwise valid `PL` application for `"500000.01"`
- **THEN** the response is 422 problem details whose detail names `amount`, no application is stored and no `ApplicationSubmitted` is published

#### Scenario: Tenor outside the product range is rejected

- **GIVEN** the tenant's published `PL` product allows 6–36 months
- **WHEN** a channel client submits an otherwise valid `PL` application for 48 months
- **THEN** the response is 422 problem details whose detail names `tenorMonths`, and no application is stored

#### Scenario: Unknown product code is rejected

- **GIVEN** the tenant has no product `ZZ`
- **WHEN** a channel client submits an otherwise valid application for `ZZ`
- **THEN** the response is 422 problem details whose detail names `productCode`, and no application is stored

#### Scenario: Another tenant's product is not accepted

- **GIVEN** only another tenant has a product `XL`
- **WHEN** a channel client of this tenant submits an otherwise valid application for `XL`
- **THEN** the response is 422 problem details whose detail names `productCode`, and nothing is stored for either tenant

#### Scenario: Zero declared income is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with declared monthly income `"0.00"`
- **THEN** the response is 422 problem details whose detail names `declaredMonthlyIncome`, and no application is stored

### Requirement: Product version pinning (LND-INT-001)

An accepted application SHALL be pinned to the product version it was checked against, and that version SHALL NOT change when a newer version is published.

#### Scenario: Application is pinned to the published version

- **GIVEN** a tenant whose `PL` product has versions 1 and 2
- **WHEN** a channel client submits a valid `PL` application, then version 3 is published, then the client reads the application
- **THEN** both the submission response and the read show product version 2

### Requirement: Explicit consent capture (LND-INT-006)

The system SHALL accept a submission only when it carries exactly one consent each for `credit_check`, `data_processing` and `terms`, each with the version of the terms the borrower accepted. A submission missing any of them SHALL get 422 problem details naming each missing consent, and SHALL store nothing and publish nothing. A consent of any other type, a consent without a terms version, or the same type given twice SHALL get 400 problem details.

#### Scenario: Missing credit-check consent is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with `data_processing` and `terms` consents but no `credit_check` consent
- **THEN** the response is 422 problem details whose detail names `credit_check`, no application or consent is stored and no `ApplicationSubmitted` is published

#### Scenario: Duplicate consent type is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with two `terms` consents
- **THEN** the response is 400 problem details, and no application is stored

### Requirement: Recorded and viewable consents (LND-CMP-001)

For each accepted consent, the system SHALL store a consent record that holds the consent type, the terms version as sent, the submission's channel, the time the system recorded it and the borrower's customer reference. The application read SHALL show these records.

#### Scenario: Stored consent has terms version, time and channel

- **GIVEN** a channel client of this tenant acts for customer reference `SYN-CUST-001`
- **WHEN** the client submits a valid application on channel `web` with a `credit_check` consent for terms version `CC-2026.1`, then reads it
- **THEN** the read shows a `credit_check` consent with terms version `CC-2026.1`, channel `web` and a recorded time between the request's start and end, alongside the `data_processing` and `terms` consents

### Requirement: Application read-back (LND-INT-001)

The system SHALL return an application, with its consents, to a channel client only when the application belongs to the client's tenant and to the borrower named by the request's customer reference. In every other case, the response SHALL be 404 problem details. In-process, the system SHALL return an application to its own tenant only.

#### Scenario: Borrower reads their application

- **GIVEN** a channel client of this tenant submitted an application for customer reference `SYN-CUST-001`
- **WHEN** the client reads that application for `SYN-CUST-001`
- **THEN** the response is 200 with the same body the submission returned

#### Scenario: Another tenant's client gets 404

- **GIVEN** a channel client of this tenant submitted an application for customer reference `SYN-CUST-001`
- **WHEN** a channel client of another tenant reads that application id for `SYN-CUST-001`
- **THEN** the response is 404 problem details

#### Scenario: Another borrower gets 404

- **GIVEN** a channel client of this tenant submitted an application for customer reference `SYN-CUST-001`
- **WHEN** the same client reads that application for customer reference `SYN-CUST-002`
- **THEN** the response is 404 problem details

#### Scenario: Application is read in-process by its tenant only

- **GIVEN** a channel client of this tenant submitted an application
- **WHEN** another module reads that application id through the intake service for this tenant and for another tenant
- **THEN** the read for this tenant returns the application with its consents, and the read for the other tenant returns nothing

### Requirement: Loan purpose (LND-INT-001, LND-INT-005)

A submission MAY carry a free-text loan purpose of 1 to 200 characters after trimming. The system SHALL store it and show it on the application read; an application submitted without one SHALL show no purpose. A purpose that is empty after trimming, longer than 200 characters or not a string SHALL get 400 problem details naming `purpose`.

#### Scenario: Purpose is stored and read back

- **GIVEN** a channel client of this tenant acts for customer reference `SYN-CUST-001`
- **WHEN** the client submits an otherwise valid application with purpose `  Debt consolidation  `, then reads it
- **THEN** the submission is 201, and both it and the read show purpose `Debt consolidation`

#### Scenario: Purpose over 200 characters is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with a purpose of 201 characters
- **THEN** the response is 400 problem details whose errors name `purpose`, and no application is stored
