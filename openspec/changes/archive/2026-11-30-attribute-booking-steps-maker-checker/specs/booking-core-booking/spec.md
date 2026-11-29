## ADDED Requirements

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
