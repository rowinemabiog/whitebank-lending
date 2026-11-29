# booking-core-booking Specification

## Purpose

The checker half of booking: a loan operations supervisor who is not the maker approves a submitted booking, which creates the loan account in core with the accepted terms, disburses the accepted amount to the borrower's account and publishes `LoanBooked`, exactly once across retries and races. It also covers segregation of duties, core outages, tenant limits and the checker's view of the staff `booking` page.

## Requirements

### Requirement: The checker's approval books the loan in core and disburses (LND-BKG-002)

When a submitted, unbooked booking's checklist is ready, `POST /v1/bookings/{applicationId}/approval` by a supervisor who is not the maker SHALL create the core loan account with the accepted offer's terms and the disbursement account as settlement account, disburse the accepted amount to that account (`LND-BKG-003`), store the checker, both references, the provider mode and the booking time, return 201, and publish one `LoanBooked`. The case SHALL then show stage `disbursed`.

#### Scenario: Approving a pending booking books the loan in core and disburses

- **GIVEN** every provider runs in simulated mode, an `ops` user submitted the booking of a signed F1 application for 150000.00 over 24 months with disbursement account `SYN-ACCT-F1-0001`, and a staff user of the tenant with roles `ops` and `opssup` and display name `Synthetic Checker` is signed in
- **WHEN** the user approves the application's booking
- **THEN** the response is 201 with a booking whose checker is `Synthetic Checker`, whose core loan reference starts with `SIM-LN-`, whose disbursement reference starts with `SIM-DSB-` and whose provider mode is `simulated`
- **AND** core was asked to create the loan account with the accepted offer's core product, 150000.00, 24 months and the offer's rate, settlement account `SYN-ACCT-F1-0001`, and to disburse 150000.00 to `SYN-ACCT-F1-0001`
- **AND** one `LoanBooked` is published for the tenant with the application id, the booking id and the core loan reference
- **AND** the case's stage is `disbursed`, the application is not in the waiting-for-checker list, and its checklist shows the same booking

### Requirement: The maker never checks their own booking (LND-CMP-011)

When the signed-in user is the booking's maker, `POST /v1/bookings/{applicationId}/approval` SHALL return a 403 problem, even when the user holds `opssup`, and SHALL call no core service, store nothing and publish nothing.

#### Scenario: The maker approving their own booking gets 403

- **GIVEN** a staff user with roles `ops` and `opssup` submitted the booking of a signed F1 application
- **WHEN** the same user approves it
- **THEN** the response is a 403 problem, the booking has no core loan reference, no `LoanBooked` is published, and the case's stage is `pending_checker`

### Requirement: Only a loan operations supervisor approves bookings (LND-WF-005)

Only role `opssup` MAY call `POST /v1/bookings/{applicationId}/approval`; any other role, including `ops` and `compliance`, SHALL get a 403 problem. An application that is unknown or belongs to another tenant SHALL get a 404 problem and SHALL not be booked.

#### Scenario: A non-supervisor ops user gets 403

- **GIVEN** an `ops` user submitted the booking of a signed F1 application, and another staff user of the tenant with role `ops` only, and one with role `compliance`, are signed in
- **WHEN** each of them approves the booking
- **THEN** both responses are 403 problems, the booking has no core loan reference, and no `LoanBooked` is published

#### Scenario: Another tenant's booking returns 404

- **GIVEN** tenant A has a submitted booking of a signed F1 application, and a staff user of tenant B with roles `ops` and `opssup` is signed in
- **WHEN** the user approves that application's booking
- **THEN** the response is a 404 problem, tenant A's booking has no core loan reference, and no `LoanBooked` is published

### Requirement: Booking happens exactly once (LND-BKG-004)

An application SHALL be booked in core and disbursed at most once, and SHALL have at most one stored repayment schedule. An approval of a booking that is already booked SHALL return 200 with the stored booking and schedule, call no core service to create another account or disbursement, and publish nothing. Approvals that race SHALL together store one core loan reference, one disbursement reference and one schedule, and publish one `LoanBooked`.

#### Scenario: A second approval returns the same booking without booking again

- **GIVEN** a supervisor approved the submitted booking of a signed F1 application
- **WHEN** a supervisor who is not the maker approves it again
- **THEN** the response is 200 with the same core loan reference, disbursement reference, booking time and schedule, and no second `LoanBooked` is published

#### Scenario: Concurrent approvals book exactly once

- **GIVEN** an `ops` user submitted the booking of a signed F1 application for 24 months, and two staff users of the tenant with roles `ops` and `opssup` are signed in
- **WHEN** both approve the booking at the same time
- **THEN** one response is 201 and the other 200, both with the same core loan reference, disbursement reference and schedule
- **AND** exactly one `LoanBooked` is published, and the booking has exactly 24 schedule lines

### Requirement: Approval needs a submitted booking whose checklist still passes (LND-WF-005)

`POST /v1/bookings/{applicationId}/approval` SHALL return a 409 problem when the application has no submitted booking, and a 422 problem whose `errors` lists the label of each failed checklist item when the checklist no longer passes. Neither SHALL call core, store anything or publish anything.

#### Scenario: Approving an unsubmitted application is refused

- **GIVEN** a signed F1 application whose booking was not submitted, and a supervisor of the tenant is signed in
- **WHEN** the supervisor approves its booking
- **THEN** the response is a 409 problem, no booking is stored, no `LoanBooked` is published, and the case's stage is `booking`

#### Scenario: A checklist that fails at approval blocks booking

- **GIVEN** an `ops` user submitted the booking of a signed F1 application, and its disbursement account was removed afterwards
- **WHEN** a supervisor who is not the maker approves the booking
- **THEN** the response is a 422 problem whose `errors` is exactly `["Disbursement account present"]`
- **AND** the booking has no core loan reference, no `LoanBooked` is published, and the case's stage is `pending_checker`

### Requirement: A core outage leaves the booking waiting (LND-BKG-004)

When core banking is unavailable, `POST /v1/bookings/{applicationId}/approval` SHALL return a 503 problem, store nothing on the booking, store no schedule and publish nothing; the case SHALL stay in `pending_checker`, and a later approval SHALL be able to book it.

#### Scenario: A core outage leaves the booking in Pending checker

- **GIVEN** every provider runs in simulated mode, and an `ops` user submitted the booking of a signed F1 application whose disbursement account is `SYN-ACCT-OUTAGE`
- **WHEN** a supervisor who is not the maker approves the booking
- **THEN** the response is a 503 problem
- **AND** the booking has no core loan reference, disbursement reference or schedule, no `LoanBooked` is published, and the case's stage is `pending_checker`
- **AND** once the disbursement account is set to `SYN-ACCT-F1-0001`, a further approval returns 201 with one schedule

### Requirement: Checker's booking screen (LND-WF-005)

For `opssup` users the `booking` page SHALL title the waiting table `Waiting for your check` and select the first waiting booking by default. A submitted, unbooked case SHALL show a `Booking check` card with maker, key, checklist and an "Approve and book" button (for `opssup` only). After approval the card SHALL show the core loan reference with its provider mode, and the disbursement. A refused or failed approval SHALL show its reason in an alert.

#### Scenario: Approving from the booking screen books the loan

- **GIVEN** every provider runs in simulated mode, the seeded user `ops` submitted the booking of a new signed F1 applicant from the booking screen, and the seeded user `opssup` is signed in
- **WHEN** they open Booking, then select that applicant and choose "Approve and book"
- **THEN** on opening, a `Booking check` card is shown before any case is selected
- **AND** after approval the applicant leaves the Waiting for your check table
- **AND** the card shows `Booked in core` with a loan reference starting with `SIM-LN-` labelled `simulated`, and the disbursement to `SYN-ACCT-F1-0001`

#### Scenario: A core outage shows an error and keeps the booking waiting

- **GIVEN** every provider runs in simulated mode, the seeded user `ops` submitted the booking of a new signed F1 applicant whose disbursement account is `SYN-ACCT-OUTAGE`, and the seeded user `opssup` is signed in
- **WHEN** they open Booking, select that applicant and choose "Approve and book"
- **THEN** an alert says core banking is unavailable and nothing was disbursed
- **AND** the applicant is still in the Waiting for your check table

### Requirement: The approval stores core's repayment schedule (LND-BKG-002)

A successful approval SHALL send core the booking date in Asia/Manila as value date, store the repayment schedule core returned with the booking, and return it on the booking.

#### Scenario: The stored schedule reconciles with the offer and the signed disclosure

- **GIVEN** every provider runs in simulated mode, and an `ops` user submitted the booking of a signed F1 application for 150000.00 over 24 months
- **WHEN** a supervisor who is not the maker approves the booking
- **THEN** the response's booking has 24 schedule lines numbered 1 to 24, each with a due date later than the one before it
- **AND** the principal lines sum to 150000.00 exactly, the interest lines to the accepted offer's total interest, and the line totals to its total repayable
- **AND** each line's total, principal and interest appear as the same-numbered line of the signed disclosure statement's repayment schedule

### Requirement: The booking screen shows the booked schedule (LND-BKG-002)

Once a booking is booked, the `booking` page's card for it SHALL show the repayment schedule table (number, due date, principal, interest, total) with a totals row, below the `Booked in core` message.

#### Scenario: The booking screen shows the schedule after approval

- **GIVEN** every provider runs in simulated mode, the seeded user `ops` submitted the booking of a new signed F1 applicant for 150000.00 over 24 months, and the seeded user `opssup` is signed in
- **WHEN** they open Booking, select that applicant and choose "Approve and book"
- **THEN** the card shows a repayment schedule with 24 rows whose totals row reads `150,000.00` principal, `43,200.00` interest and `193,200.00` total

### Requirement: Reading a booking with its schedule (LND-BKG-002)

`GET /v1/bookings/{applicationId}` SHALL return the application's booking with the accepted amount, the disbursement account and its stored repayment schedule (empty until booked) to roles `branch`, `officer`, `approver` and `ops`, and to `compliance` (read-only access to every GET, ADR-0006 R4); any other role SHALL get a 403 problem. An application that is unknown, has no booking or belongs to another tenant SHALL get a 404 problem.

#### Scenario: A loan officer reads a booked loan's schedule

- **GIVEN** every provider runs in simulated mode, a supervisor approved the submitted booking of a signed F1 application for 150000.00 over 24 months, and a staff user of the tenant with role `officer` is signed in
- **WHEN** the user reads that application's booking
- **THEN** the response is 200 with the booking's core loan reference, provider mode `simulated`, disbursed amount 150000.00, disbursement account `SYN-ACCT-F1-0001` and 24 schedule lines, each with a number, a due date, a principal, an interest and a total

#### Scenario: A submitted, unbooked booking has an empty schedule

- **GIVEN** an `ops` user submitted the booking of a signed F1 application, and no one approved it
- **WHEN** an `ops` user reads that application's booking
- **THEN** the response is 200 with no core loan reference and an empty schedule

#### Scenario: Reading a booking needs a case or booking role

- **GIVEN** a supervisor approved the submitted booking of a signed F1 application, and a staff user of the tenant with role `collections` only is signed in
- **WHEN** the user reads that application's booking
- **THEN** the response is a 403 problem

#### Scenario: Another tenant's booking is not visible

- **GIVEN** tenant A has a booked F1 application, and a staff user of tenant B with role `officer` is signed in
- **WHEN** the user reads that application's booking
- **THEN** the response is a 404 problem

### Requirement: Booked loan on the case page (LND-BKG-002)

On a case in stage `disbursed`, the case page's Next action card SHALL show the core loan account, the disbursed amount, the monthly instalment, the account it was paid to and the booking time, labelled `From core banking at booking` with the booking's provider mode, as in the prototype, and a collapsed `Show repayment schedule` control that reveals the repayment schedule table (number, due date, principal, interest, total, with a totals row).

#### Scenario: The case page shows the booked loan

- **GIVEN** every provider runs in simulated mode, the seeded user `opssup` approved the booking of a new signed F1 applicant for 150000.00 over 24 months paid to `SYN-ACCT-F1-0001`, and the seeded user `officer` is signed in
- **WHEN** they open that applicant's case
- **THEN** the Next action card shows a core loan account starting with `SIM-LN-`, disbursed `₱150,000.00`, monthly `₱8,050.00`, paid to `SYN-ACCT-F1-0001` and a booking time, labelled `From core banking at booking · simulated`
- **AND** the repayment schedule table is hidden until they open `Show repayment schedule`, which shows 24 rows whose totals row reads `150,000.00` principal, `43,200.00` interest and `193,200.00` total

### Requirement: The booked event names the checker (LND-WF-011, LND-CMP-011)

The `LoanBooked` published by a successful approval SHALL carry the checker's display name, alongside the application id, the booking id and the core loan reference.

#### Scenario: The booked event names the checker

- **GIVEN** every provider runs in simulated mode, an `ops` user submitted the booking of a signed F1 application, and a staff user of the tenant with roles `ops` and `opssup` and display name `Synthetic Checker` is signed in
- **WHEN** the user approves the application's booking
- **THEN** the response is 201, and one `LoanBooked` is published for the tenant with the application id, the booking id, the core loan reference and checker name `Synthetic Checker`

### Requirement: The booking card names the applicant (LND-BKG-001)

The `booking` page SHALL title the selected case's card with the applicant's display name, never the application id, whether the case is ready, waiting for the checker or booked.

#### Scenario: The booked card is titled with the applicant's name

- **GIVEN** every provider runs in simulated mode, the seeded user `ops` submitted the booking of a new signed F1 applicant from the booking screen, and the seeded user `opssup` is signed in
- **WHEN** they open Booking, select that applicant, choose "Approve and book", and reload the page
- **THEN** the card shows `Booked in core` and its title is `Pre-booking checklist · ` followed by the applicant's name
