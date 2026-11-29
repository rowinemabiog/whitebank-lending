## MODIFIED Requirements

### Requirement: Signed cases are ready to book (LND-BKG-001)

`GET /v1/bookings/ready` SHALL list the signed-in user's tenant's cases in stage `booking`, newest submission first, each with its application id, display name, product name, amount and tenor. The amount and tenor SHALL be the accepted offer's, the terms that are booked, or the requested ones when the application has no accepted offer. A case leaves the list once its booking is submitted.

#### Scenario: A signed case appears as ready to book

- **GIVEN** the demo seed has run, and the seeded user `ops` is signed in
- **WHEN** the user lists the cases ready to book
- **THEN** the response is 200 and contains `Synthetic Applicant Eleven` with product `Personal loan`, amount `"150000.00"` and tenor 24
- **AND** it does not contain `Synthetic Applicant Three`, whose offer is not accepted

#### Scenario: A ready case shows its accepted counter-offer's terms

- **GIVEN** every provider runs in simulated mode, a signed F1 application requested 150000.00 over 24 months and its accepted offer is 120000.00 over 36 months, and a staff user of the tenant with role `ops` is signed in
- **WHEN** the user lists the cases ready to book
- **THEN** the application is listed with amount `"120000.00"` and tenor 36

### Requirement: Pre-booking checklist (LND-BKG-001)

`GET /v1/bookings/{applicationId}/checklist` SHALL return the applicant's display name and four items, each with a label, passed flag and detail, evaluated on every read: `Approvals complete` (offer accepted), `Documents signed` (certificate stored, every hash verifies), `KYC passed` (decision KYC outcome pass) and `Disbursement account present`. It SHALL also return `ready` (every item passed) and the booking once submitted.

#### Scenario: A signed case passes every checklist item

- **GIVEN** the demo seed has run, and the seeded user `ops` is signed in
- **WHEN** the user reads the checklist of `Synthetic Applicant Eleven`
- **THEN** the response is 200 with display name `Synthetic Applicant Eleven`, `ready` true and no booking, and the four items passed with details `150,000.00 / 24 months`, `Agreement, disclosure, promissory note`, `Passed at decision` and `SYN-ACCT-F1-0001`

#### Scenario: An unsigned case fails Documents signed

- **GIVEN** every provider runs in simulated mode, and borrower `SYN-F1-PRIME` accepted an approved offer for 150000.00 over 24 months but has not signed
- **WHEN** a staff user of the tenant with role `ops` reads the application's checklist
- **THEN** the response is 200 with `ready` false, `Approvals complete`, `KYC passed` and `Disbursement account present` passed, and `Documents signed` failed with detail `Signatures outstanding`
- **AND** the application is not in the tenant's ready list

### Requirement: The maker submits a booking for the checker (LND-WF-005)

When the application's checklist is ready and it has no booking, `POST /v1/bookings/{applicationId}` SHALL store one booking with the signed-in user as maker, the key and the submission time, return 201 with the booking (id, application id, maker name, idempotency key, submission time), and publish one `BookingSubmitted` for the tenant with the application id, the booking id and the maker's display name. The case SHALL then show stage `pending_checker`.

#### Scenario: Submitting a ready case moves it to Pending checker

- **GIVEN** every provider runs in simulated mode, borrower `SYN-F1-PRIME` accepted and signed an approved offer, and a staff user of the tenant with role `ops` and display name `Synthetic Maker` is signed in
- **WHEN** the user submits the application's booking with idempotency key `bk-test-1`
- **THEN** the response is 201 with a booking whose maker is `Synthetic Maker` and whose key is `bk-test-1`
- **AND** one `BookingSubmitted` is published for the tenant with the application id, the booking id and maker name `Synthetic Maker`
- **AND** the case's stage is `pending_checker`, and the application is in the tenant's waiting-for-checker list and not in its ready list

### Requirement: Staff list bookings waiting for the checker (LND-WF-005)

`GET /v1/bookings/pending` SHALL list the signed-in user's tenant's submitted bookings whose case is in stage `pending_checker`, newest submission first, each with the application id, display name, amount, tenor, maker name, idempotency key and submission time. The amount and tenor SHALL be the accepted offer's, or the requested ones when the application has no accepted offer.

#### Scenario: The waiting-for-checker list shows maker and key

- **GIVEN** an `ops` user with display name `Synthetic Maker` submitted the booking of a signed F1 application with key `bk-test-1`
- **WHEN** the user lists the bookings waiting for the checker
- **THEN** the list contains the application with amount `"150000.00"`, maker `Synthetic Maker` and key `bk-test-1`

#### Scenario: A waiting booking shows its accepted counter-offer's terms

- **GIVEN** a signed F1 application requested 150000.00 over 24 months, its accepted offer is 120000.00 over 36 months, and an `ops` user submitted its booking
- **WHEN** the user lists the bookings waiting for the checker
- **THEN** the application is listed with amount `"120000.00"` and tenor 36
