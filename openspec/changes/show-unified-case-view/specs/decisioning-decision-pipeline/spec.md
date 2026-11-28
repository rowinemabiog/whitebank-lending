## MODIFIED Requirements

### Requirement: Reproducible decision record (LND-NFR-011)

Each decision record SHALL hold the application id, the facts each rule used, the normalised result and provider mode of each check, each rule's result, the rule set's product code and version, the model version, score, grade, probability of default and score reasons when scored, the rules outcome, the outcome, the triggers, the borrower reason codes, and the recommended terms announced with the decision (none unless approved). It SHALL NOT hold the applicant's display name or birth date.

#### Scenario: Decision record carries versions and simulated labels

- **GIVEN** the F1 prime application has been decided for the tenant
- **WHEN** a module reads its decision record
- **THEN** the record shows rule set `PL` version 1, model version `cold-start-v1`, provider mode `simulated` for the credit bureau, KYC, AML, fraud and income verification checks, and recommended terms 150000.00 over 24 months at 14.40
- **AND** it contains neither the applicant's display name nor birth date
