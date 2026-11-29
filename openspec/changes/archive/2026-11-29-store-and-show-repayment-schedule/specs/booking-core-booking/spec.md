## MODIFIED Requirements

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

### Requirement: A core outage leaves the booking waiting (LND-BKG-004)

When core banking is unavailable, `POST /v1/bookings/{applicationId}/approval` SHALL return a 503 problem, store nothing on the booking, store no schedule and publish nothing; the case SHALL stay in `pending_checker`, and a later approval SHALL be able to book it.

#### Scenario: A core outage leaves the booking in Pending checker

- **GIVEN** every provider runs in simulated mode, and an `ops` user submitted the booking of a signed F1 application whose disbursement account is `SYN-ACCT-OUTAGE`
- **WHEN** a supervisor who is not the maker approves the booking
- **THEN** the response is a 503 problem
- **AND** the booking has no core loan reference, disbursement reference or schedule, no `LoanBooked` is published, and the case's stage is `pending_checker`
- **AND** once the disbursement account is set to `SYN-ACCT-F1-0001`, a further approval returns 201 with one schedule

## ADDED Requirements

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
