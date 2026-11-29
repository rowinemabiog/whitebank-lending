## MODIFIED Requirements

### Requirement: Bureau, fraud, identity and amount referral triggers (LND-DEC-006)

Rule set version 1 SHALL refer an application that passes every knockout when the bureau returned a thin file or no hit, when the fraud risk is medium or high or identity verification failed, or when the amount is above the product version's auto-approval limit.

#### Scenario: Fraud persona is referred

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-FRAUD-HIGH`
- **THEN** the decision record has outcome `referred` and its fraud and identity rule failed

#### Scenario: Amount above the auto-approval limit is referred

- **GIVEN** the tenant's `PL` product version 1 with an auto-approval limit of 300000.00 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F1-PRIME`, amount 350000.00
- **THEN** the decision record has outcome `referred` and its auto-approval limit rule failed, while every other rule passed

#### Scenario: F2 thin-file persona is referred with a thin-file trigger in the referral band

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F2-THIN`, aged 27, amount 200000.00 over 36 months, declared monthly income 56000.00
- **THEN** the decision record has outcome `referred`, score 610 and grade `C`, its bureau file rule failed and every other rule passed
- **AND** its triggers are the thin-file trigger and the score-band trigger
