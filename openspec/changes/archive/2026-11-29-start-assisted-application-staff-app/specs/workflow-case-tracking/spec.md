# Spec Delta

## ADDED Requirements

### Requirement: Staff-assisted creation names the staff user (LND-WF-011, LND-INT-005)

When a staff user submitted the application on the customer's behalf, the case's creation entry SHALL have that staff user's display name as actor instead of `System`. Its action, time and stages SHALL be as for any other creation entry.

#### Scenario: Staff-assisted creation names the staff user

- **GIVEN** the API is booted and a staff user of tenant A with role `officer` is signed in
- **WHEN** `ApplicationSubmitted` with channel `branch`, assisted by `Synthetic Assisting Officer`, is published for tenant A for a new application, and the user opens that case's detail
- **THEN** the first activity entry has actor `Synthetic Assisting Officer`, action `Application submitted from branch`, no stage before and stage after `submitted`
