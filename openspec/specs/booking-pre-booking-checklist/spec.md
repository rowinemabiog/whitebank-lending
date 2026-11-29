# booking-pre-booking-checklist Specification

## Purpose

Loan operations' pre-booking step for signed cases: the list of cases ready to book, the live four-item pre-booking checklist (approvals, signed documents, KYC, disbursement account), the maker's idempotent submission that publishes `BookingSubmitted` and moves the case to Pending checker, the waiting-for-checker list, role and tenant limits, and the staff `booking` page. The checker's approval and core booking are in `booking-core-booking`.

## Requirements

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

### Requirement: Resubmission never creates a second booking (LND-WF-005)

An application SHALL have at most one booking. Submitting again with the same idempotency key SHALL return 200 with the same booking. Submitting with a different key after a booking exists SHALL return a 409 problem. Neither SHALL publish anything.

#### Scenario: Resubmitting with the same key returns the same booking

- **GIVEN** an `ops` user submitted the booking of a signed F1 application with key `bk-test-1`
- **WHEN** the user submits it again with key `bk-test-1`
- **THEN** the response is 200 with the same booking id and submission time, and no second `BookingSubmitted` is published

#### Scenario: A different key after submission is refused

- **GIVEN** an `ops` user submitted the booking of a signed F1 application with key `bk-test-1`
- **WHEN** the user submits it again with key `bk-test-2`
- **THEN** the response is a 409 problem, the booking keeps key `bk-test-1`, and no second `BookingSubmitted` is published

### Requirement: Submission requires an idempotency key (LND-WF-005)

`POST /v1/bookings/{applicationId}` SHALL require an `Idempotency-Key` header of 1 to 64 characters from `[A-Za-z0-9_-]`, and SHALL return a 400 problem, store nothing and publish nothing when it is missing or malformed.

#### Scenario: Submitting without an idempotency key is refused

- **GIVEN** a signed F1 application, and a staff user with role `ops` is signed in
- **WHEN** the user submits its booking without an `Idempotency-Key` header
- **THEN** the response is a 400 problem, no booking is stored, and no `BookingSubmitted` is published

### Requirement: A failing checklist blocks submission (LND-BKG-001)

When any checklist item fails, `POST /v1/bookings/{applicationId}` SHALL return a 422 problem whose `errors` lists the label of each failed item, store nothing and publish nothing.

#### Scenario: Submitting an unsigned case returns 422 listing the failed items

- **GIVEN** borrower `SYN-F1-PRIME` accepted an approved offer but has not signed, and a staff user of the tenant with role `ops` is signed in
- **WHEN** the user submits the application's booking with key `bk-test-1`
- **THEN** the response is a 422 problem whose `errors` is exactly `["Documents signed"]`
- **AND** no booking is stored, no `BookingSubmitted` is published, and the case's stage is unchanged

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

### Requirement: Booking routes are limited to loan operations and their tenant (LND-WF-005)

Role `ops` MAY call every booking route except the checker's approval, which only role `opssup` MAY call (see `booking-core-booking`). Role `compliance` MAY call the booking GET routes. Any other role SHALL get a 403 problem. An application that is unknown or belongs to another tenant SHALL get a 404 problem, and SHALL be neither checked nor submitted.

#### Scenario: A non-ops role gets 403

- **GIVEN** the demo seed has run
- **WHEN** the seeded user `officer` lists the ready cases, reads the checklist of `Synthetic Applicant Eleven` and submits its booking, and the seeded user `compliance` submits its booking
- **THEN** all four responses are 403 problems, and `Synthetic Applicant Eleven` has no booking

#### Scenario: Another tenant's application returns 404

- **GIVEN** tenant A has a signed F1 application, and a staff user of tenant B with role `ops` is signed in
- **WHEN** the user reads that application's checklist, submits its booking, and lists tenant B's ready cases
- **THEN** the checklist and submit responses are 404 problems, the ready list does not contain tenant A's application, and no `BookingSubmitted` is published

### Requirement: Booking screen (LND-BKG-001)

The staff `booking` page SHALL show a Ready to book table (applicant and application id, product, amount), the selected case's checklist (label, pass or fail, detail), a "Submit booking for checker" button disabled until every item passes, and a Waiting for checker table (applicant, amount, maker, key). It SHALL select the first ready case by default; `opssup` users get the checker's view of `booking-core-booking`. An empty table SHALL say `Nothing ready to book` or `None`.

#### Scenario: Booking screen shows a ready case with its passing checklist

- **GIVEN** the demo seed has run, and the seeded user `ops` is signed in
- **WHEN** they open Booking and select `Synthetic Applicant Eleven`
- **THEN** the Ready to book table shows `Synthetic Applicant Eleven` with `Personal loan` and `₱150,000`
- **AND** the checklist shows `Approvals complete`, `Documents signed`, `KYC passed` and `Disbursement account present`, each passed, and "Submit booking for checker" is enabled

#### Scenario: Submitting from the booking screen moves the case to Waiting for checker

- **GIVEN** every provider runs in simulated mode, a borrower of the Phase 1 tenant accepted and signed an approved F1 offer for a new applicant, and the seeded user `ops` is signed in
- **WHEN** they open Booking, select that applicant and choose "Submit booking for checker"
- **THEN** the applicant leaves the Ready to book table and appears in the Waiting for checker table with maker `Marco Bautista` and a key
