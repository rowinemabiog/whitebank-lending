## MODIFIED Requirements

### Requirement: Case screen shows the case and its history (LND-WF-006)

The staff `case` screen SHALL open from an applicant on All applications and show, read-only: the applicant, product, amount, tenor, channel, submission time, CIF or "New to bank", the stage strip, and the activity history, newest first. Its only actions SHALL be the "Recommend decision" and "Request documents" buttons that an officer sees on a case in `review` with no open document request.

#### Scenario: History appears newest first

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications, choose Closed and choose `Synthetic Applicant Five`
- **THEN** the activity history lists `Loan booked in core` first and `Application submitted from branch` last, six entries in all
