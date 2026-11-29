## MODIFIED Requirements

### Requirement: Only officers can recommend from the case screen (LND-WF-006)

Only an officer on a case in `review` with no open document request SHALL see the "Recommend decision" button. On a case in `approval`, the Next action card SHALL show the latest recommendation read-only. While a document request is open, it SHALL show the waiting message of the document request. On a case in `disbursed`, it SHALL show the booked loan (`booking-core-booking`). Otherwise it SHALL say `No action for your role at this stage.`

#### Scenario: An approver sees no recommend form

- **GIVEN** the demo seed has run, and the seeded user `approver` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant Two`
- **THEN** the case screen shows Review as the current stage, no "Recommend decision" button, and `No action for your role at this stage.` in the Next action card
