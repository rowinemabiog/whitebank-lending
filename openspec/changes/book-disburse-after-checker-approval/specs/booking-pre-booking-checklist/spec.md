## MODIFIED Requirements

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

The staff `booking` page SHALL show a Ready to book table (applicant name and application id, product, amount), the checklist of the selected case with each item's label, pass or fail mark and detail, a "Submit booking for checker" button disabled until every item passes, and a Waiting for checker table (applicant, amount, maker, key). With no case selected, the page SHALL select the first ready case; for a user with role `opssup`, the checker's view in `booking-core-booking` SHALL apply instead (its own table title and default selection). An empty table SHALL say `Nothing ready to book` or `None`.

#### Scenario: Booking screen shows a ready case with its passing checklist

- **GIVEN** the demo seed has run, and the seeded user `ops` is signed in
- **WHEN** they open Booking and select `Synthetic Applicant Eleven`
- **THEN** the Ready to book table shows `Synthetic Applicant Eleven` with `Personal loan` and `₱150,000`
- **AND** the checklist shows `Approvals complete`, `Documents signed`, `KYC passed` and `Disbursement account present`, each passed, and "Submit booking for checker" is enabled

#### Scenario: Submitting from the booking screen moves the case to Waiting for checker

- **GIVEN** every provider runs in simulated mode, a borrower of the Phase 1 tenant accepted and signed an approved F1 offer for a new applicant, and the seeded user `ops` is signed in
- **WHEN** they open Booking, select that applicant and choose "Submit booking for checker"
- **THEN** the applicant leaves the Ready to book table and appears in the Waiting for checker table with maker `Marco Bautista` and a key
