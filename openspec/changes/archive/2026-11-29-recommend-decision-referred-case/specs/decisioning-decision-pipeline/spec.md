## MODIFIED Requirements

### Requirement: Referrals carry no borrower reasons or terms (LND-DEC-006)

A referral SHALL carry no borrower reason codes, and its `DecisionMade` SHALL carry no recommended terms. When the referred application was scored and the score gives recommended terms, the decision record SHALL hold them as the AI terms: the score's amount and tenor at the pinned product version's rate for the grade. Otherwise the record SHALL hold no recommended terms.

#### Scenario: Income-mismatch persona is referred for income mismatch

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-INCOME-MISMATCH`, declared monthly income 85000.00, amount 150000.00 over 24 months
- **THEN** the decision record has outcome `referred`, its income mismatch rule failed, and its score is 580, below 600
- **AND** `DecisionMade` is published with outcome `referred`, no reason codes and no recommended terms

#### Scenario: A referral keeps the AI terms in its decision record only

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F2-THIN`, aged 27, amount 200000.00 over 36 months, declared monthly income 56000.00
- **THEN** the decision record has outcome `referred`, grade `C` and recommended terms 100000.00 over 36 months at 19.20
- **AND** `DecisionMade` is published with outcome `referred`, no reason codes and no recommended terms

### Requirement: Reproducible decision record (LND-NFR-011)

Each decision record SHALL hold the application id, the facts each rule used, the normalised result and provider mode of each check, each rule's result, the rule set's product code and version, the model version, score, grade, probability of default and score reasons when scored, the rules outcome, the outcome, the triggers, the borrower reason codes, and the recommended terms (an approval's terms or a referral's AI terms). It SHALL NOT hold the applicant's display name or birth date.

#### Scenario: Decision record carries versions and simulated labels

- **GIVEN** the F1 prime application has been decided for the tenant
- **WHEN** a module reads its decision record
- **THEN** the record shows rule set `PL` version 1, model version `cold-start-v1`, provider mode `simulated` for the credit bureau, KYC, AML, fraud and income verification checks, and recommended terms 150000.00 over 24 months at 14.40
- **AND** it contains neither the applicant's display name nor birth date
