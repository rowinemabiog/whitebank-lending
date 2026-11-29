## ADDED Requirements

### Requirement: Booking steps name the maker and the checker (LND-WF-011, LND-WF-005)

The activity entry for the move to `pending_checker` SHALL have as actor the maker's display name carried by `BookingSubmitted`, and the entry for the move to `disbursed` SHALL have the checker's display name carried by `LoanBooked`, instead of `System`. Their actions, times and stages SHALL be as for any other transition entry. Every other event-driven entry SHALL keep actor `System`.

#### Scenario: Booking steps name the maker and the checker

- **GIVEN** the API is booted, tenant A has a case in stage `booking`, and a staff user of tenant A with role `officer` is signed in
- **WHEN** `BookingSubmitted` with maker name `Synthetic Maker` and then `LoanBooked` with checker name `Synthetic Checker` are published for tenant A for that application, and the user opens that case's detail
- **THEN** the last two activity entries, oldest first, are: actor `Synthetic Maker`, action `Booking submitted for checker`, stage before `booking`, stage after `pending_checker`; then actor `Synthetic Checker`, action `Loan booked in core`, stage before `pending_checker`, stage after `disbursed`
- **AND** every earlier entry has actor `System`
