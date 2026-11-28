## MODIFIED Requirements

### Requirement: Staff list cases of their tenant (LND-WF-001)

`GET /v1/cases` SHALL list the signed-in user's tenant's cases, newest submission first, filtered by `status`: `open` (default; every stage except `declined` and `disbursed`), `closed` (`declined` or `disbursed`) or `all`. Any other `status` SHALL get a 400 problem.

#### Scenario: Open list excludes closed cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user lists cases without a status
- **THEN** the response is 200, contains the seeded cases in stages `submitted`, `review`, `offer` and `booking`, and contains no case in stage `declined` or `disbursed`

#### Scenario: All list returns every case

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user lists cases with status `all`
- **THEN** the response is 200 and contains all six seeded cases, newest submission first

#### Scenario: Unknown status is refused

- **GIVEN** the seeded user `officer` is signed in
- **WHEN** the user lists cases with status `pending`
- **THEN** the response is a 400 problem

#### Scenario: Another tenant's cases are never listed

- **GIVEN** tenant B has a case, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user lists cases with status `all`, and asks for tenant B's case's detail
- **THEN** the list does not contain tenant B's case, and the detail response is a 404 problem

### Requirement: Demo cases outside production (LND-WF-001)

The demo seed SHALL give the Phase 1 tenant six synthetic cases with their activity: `Synthetic Applicant One` (`submitted`), `Synthetic Applicant Two` (`review`), `Synthetic Applicant Three` (`offer`), `Synthetic Applicant Four` (`declined`), `Synthetic Applicant Five` (`disbursed`) and `Synthetic Applicant Eleven` (`booking`, its documents signed). Running the seed again SHALL change nothing.

#### Scenario: Demo seed runs again without duplicate cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the demo seed runs again and the user lists cases with status `all`
- **THEN** the list contains each of the six seeded applicants exactly once

### Requirement: All applications screen (LND-WF-001)

The staff `apps` screen ("All applications") SHALL list the signed-in user's tenant's cases with the tabs In progress (default), Closed and All. Each row SHALL show the applicant's display name and application id, the product name and channel, the amount in whole pesos and the tenor, the stage, and the submission time. A tab with no cases SHALL say "No applications".

#### Scenario: All applications shows in-progress cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications
- **THEN** the In progress tab is selected and the table shows `Synthetic Applicant One`, `Two`, `Three` and `Eleven` with stages Submitted, Review, Offer and Booking, and does not show `Synthetic Applicant Four` or `Five`

#### Scenario: Closed tab shows declined and disbursed cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose Closed
- **THEN** the table shows `Synthetic Applicant Four` with stage Declined and `Synthetic Applicant Five` with stage Disbursed, and no other seeded applicant

#### Scenario: All tab shows every case

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose All
- **THEN** the table shows all six seeded applicants, with `Synthetic Applicant One` showing Personal loan, Mobile app, ₱150,000 and 24 months

### Requirement: Acceptance, signing and booking move the case (LND-WF-001)

For an application with a case in the event's tenant, the system SHALL move the case from `offer` to `documentation` on `OfferAccepted`, from `offer` or `documentation` to `booking` on `AgreementSigned` (a signature also stands for the acceptance when `OfferAccepted` was lost), from `booking` to `pending_checker` on `BookingSubmitted`, and from `pending_checker` to `disbursed` on `LoanBooked`.

#### Scenario: An approved case moves through to Disbursed

- **GIVEN** the API is booted and tenant A has a case in stage `offer`
- **WHEN** `OfferAccepted`, `AgreementSigned`, `BookingSubmitted` and `LoanBooked` are published in that order for tenant A for that application
- **THEN** the case's stage is `disbursed`, and the case appears in the closed list

#### Scenario: A signature on a case still in offer moves it to booking

- **GIVEN** the API is booted and tenant A has a case in stage `offer`
- **WHEN** `AgreementSigned` is published for tenant A for that application, with no `OfferAccepted` before it
- **THEN** the case's stage is `booking`, and its last activity is `Agreement signed` from `offer` to `booking`
