## MODIFIED Requirements

### Requirement: Every transition is recorded in the case activity (LND-WF-011)

The system SHALL add one activity entry when a case is created and one for each stage change, document request, borrower upload and statement analysis. Each entry SHALL hold the actor (`System` for an event or an analysis, the staff user's display name for a staff action, the applicant's display name for a borrower action), an action without the applicant's personal data, the time, the stage before (none on creation) and the stage after. Case detail SHALL return the activity oldest first.

#### Scenario: Each transition logs a System activity with stage before and after

- **GIVEN** the API is booted and a staff user of tenant A with role `officer` is signed in
- **WHEN** `ApplicationSubmitted` with channel `mobile` and then `DecisionMade` with outcome `approved` are published for tenant A for a new application, and the user opens that case's detail
- **THEN** the activity has two entries, oldest first: actor `System`, action `Application submitted from mobile app`, no stage before, stage after `submitted`; then actor `System`, action `Approved; offer ready`, stage before `submitted`, stage after `offer`
