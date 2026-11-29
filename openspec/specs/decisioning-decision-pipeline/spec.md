# decisioning-decision-pipeline Specification

## Purpose

The automated decision on every submitted application: credit bureau, KYC, AML, fraud and income checks through integration-hub, the tenant's versioned rule set (knockouts, referral triggers, score bands), the cold-start score, and one immutable, reproducible decision record per application, announced as `DecisionMade` and, on a sanctions match, `ScreeningMatchFound`. Provider outages refer instead of declining. Rule set v1's values are synthetic and need credit-policy sign-off before live use.

## Requirements

### Requirement: Automated decision on submission (LND-DEC-005)

On `ApplicationSubmitted`, the system SHALL run the credit bureau, KYC, AML, fraud and income checks for the applicant reference, evaluate the tenant's rule set for the product, store one decision record, and publish one `DecisionMade` for the tenant with the application id, decision record id, outcome, grade (none when not scored) and borrower-safe reason codes. An approval SHALL carry recommended terms: the score's amount and tenor at the pinned product version's rate for the grade.

#### Scenario: F1 prime persona is approved with score 742 and every rule passing

- **GIVEN** the tenant's `PL` product version 1 is `live` with an auto-approval limit of 300000.00 and a grade A rate of 14.40, the tenant has `PL` rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F1-PRIME`, aged 31, product `PL` version 1, amount 150000.00 over 24 months, declared monthly income 78000.00
- **THEN** the application's decision record has outcome `approved`, score 742, grade A, probability of default 0.018, and every rule passed
- **AND** one `DecisionMade` is published for the tenant with outcome `approved`, grade A, the decision record id, no reason codes, and recommended terms 150000.00 over 24 months at 14.40

### Requirement: Outcome order and score bands (LND-DEC-005)

The outcome SHALL follow this order: a failed knockout declines; otherwise any referral trigger refers, even when the score is below 600; otherwise a score of 700 or above approves, 600 to 699 refers, and below 600 declines.

#### Scenario: A score of 650 is referred

- **GIVEN** rule set version 1, a `live` product, and facts that pass every rule
- **WHEN** the rule set evaluates them with a score of 650
- **THEN** the outcome is `referred` with the score-band trigger

### Requirement: One automated decision per application (LND-DEC-005)

A second `ApplicationSubmitted` for an application that already has a decision record in that tenant SHALL change nothing and publish nothing.

#### Scenario: Duplicate submission is decided once

- **GIVEN** the F1 prime application has been decided for the tenant
- **WHEN** `ApplicationSubmitted` is published again for the tenant with the same application id
- **THEN** the application still has exactly one decision record, and no second `DecisionMade` is published

### Requirement: Policy knockouts decline without scoring (LND-DEC-002)

Rule set version 1 SHALL hold three knockouts: an applicant aged 21 to 65 on the submission date, no sanctions match in AML screening, and no existing default (a bureau worst delinquency below 90 days). A failed knockout SHALL decline the application without scoring it.

#### Scenario: Applicant over 65 is declined by knockout

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F1-PRIME`, aged 66
- **THEN** the decision record has outcome `declined`, no score, and its age rule failed
- **AND** `DecisionMade` has the reason codes `POLICY_REQUIREMENTS_NOT_MET` only, and no `ScreeningMatchFound` is published

#### Scenario: Delinquency of 90 days is an existing default

- **GIVEN** rule set version 1 and facts that pass every rule except a bureau worst delinquency of 90 days
- **WHEN** the rule set evaluates them
- **THEN** the default rule fails and the outcome is `declined` without a score

### Requirement: Sanctions match is escalated (LND-CMP-005)

When AML screening returns a match, the system SHALL publish one `ScreeningMatchFound` for the tenant with the application id, the applicant's display name, the decision record id as the screening result id, list type `sanctions`, and each match's list name and summary.

#### Scenario: Sanctions persona is declined by knockout, not scored, and escalated

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F6-SANCTIONS`, aged 52, amount 50000.00 over 12 months
- **THEN** the decision record has outcome `declined`, no score and no grade, and its sanctions rule failed
- **AND** `DecisionMade` is published with outcome `declined`, no grade, no recommended terms and the reason codes `POLICY_REQUIREMENTS_NOT_MET` only
- **AND** one `ScreeningMatchFound` is published for the tenant with the application id, the submitted display name, the decision record id, list type `sanctions` and one match with list name `OFAC SDN (simulated)` and summary `94% name match (synthetic)`

### Requirement: Income and debt referral triggers (LND-DEC-006)

Rule set version 1 SHALL refer an application that passes every knockout when debt-to-income (the bureau's existing monthly installments over verified monthly income, or declared income when unverified) is above 0.40, when declared and verified monthly income differ by more than 15% of the declared figure, or when income could not be verified.

#### Scenario: Debt-to-income above 40% is referred

- **GIVEN** rule set version 1, a `live` product, and facts that pass every rule except debt-to-income 0.41
- **WHEN** the rule set evaluates them with a score of 742
- **THEN** the outcome is `referred` and the debt-to-income rule failed

#### Scenario: Unverified income is referred

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-NO-INCOME-RECORD`
- **THEN** the decision record has outcome `referred`, and its income verified and bureau file rules failed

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

### Requirement: Product automation and missing configuration refer the case (LND-DEC-005)

When the pinned product version's automation is not `live`, the system SHALL refer an application that no knockout declined, and the decision record SHALL keep the outcome the rules and bands gave. When the tenant has no rule set for the product, the system SHALL refer the application without scoring it.

#### Scenario: Shadow automation refers an application the rules would approve

- **GIVEN** the tenant's product version is in `shadow` automation, and the tenant has a rule set for it
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F1-PRIME` on that product
- **THEN** the decision record has outcome `referred` with the automation trigger, and records `approved` as the rules outcome

#### Scenario: Product without a rule set is referred

- **GIVEN** the tenant has a `live` product with no rule set
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F1-PRIME` on that product
- **THEN** the decision record has outcome `referred` with the no-rule-set trigger, no score and no rule set version

### Requirement: Provider outages refer instead of decline (LND-NFR-005)

When any of the five checks fails with a provider-unavailable error, the system SHALL NOT score the application. It SHALL still evaluate each knockout whose data arrived and decline on a failed one; otherwise it SHALL refer the application with a trigger naming each unavailable category and its reason.

#### Scenario: Outage refers the case instead of declining it

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-OUTAGE`
- **THEN** the decision record has outcome `referred`, no score, and provider-unavailable triggers for `credit-bureau`, `kyc`, `aml`, `fraud` and `income-verification`, each with reason `outage`
- **AND** `DecisionMade` is published with outcome `referred`

#### Scenario: A sanctions match still declines when the bureau is unavailable

- **GIVEN** rule set version 1, an AML match, and a credit bureau that was unavailable
- **WHEN** the rule set evaluates them
- **THEN** the outcome is `declined` by the sanctions knockout, without a score

### Requirement: Reproducible decision record (LND-NFR-011)

Each decision record SHALL hold the application id, the facts each rule used, the normalised result and provider mode of each check, each rule's result, the rule set's product code and version, the model version, score, grade, probability of default and score reasons when scored, the rules outcome, the outcome, the triggers, the borrower reason codes, and the recommended terms (an approval's terms or a referral's AI terms). It SHALL NOT hold the applicant's display name or birth date.

#### Scenario: Decision record carries versions and simulated labels

- **GIVEN** the F1 prime application has been decided for the tenant
- **WHEN** a module reads its decision record
- **THEN** the record shows rule set `PL` version 1, model version `cold-start-v1`, provider mode `simulated` for the credit bureau, KYC, AML, fraud and income verification checks, and recommended terms 150000.00 over 24 months at 14.40
- **AND** it contains neither the applicant's display name nor birth date

### Requirement: Immutable decision record (LND-NFR-011)

A decision record SHALL NOT be updated or deleted once stored.

#### Scenario: Decision record cannot be updated

- **GIVEN** the F1 prime application has been decided for the tenant
- **WHEN** the database is asked to update or delete that decision record
- **THEN** both are refused, and the record is unchanged

### Requirement: Decision record read by its tenant only (LND-NFR-007)

The system SHALL return an application's decision record in-process only for the application's own tenant, and nothing for any other tenant.

#### Scenario: Another tenant's record is never returned

- **GIVEN** the F1 prime application has been decided for tenant A
- **WHEN** a module reads that application's decision record for tenant A and for tenant B
- **THEN** the read for tenant A returns the record, and the read for tenant B returns nothing

### Requirement: Borrower-safe decline reasons (LND-DEC-007)

Every decline SHALL carry at least one borrower reason code. A knockout decline SHALL carry only `POLICY_REQUIREMENTS_NOT_MET`. A score decline SHALL carry the score's negative reason codes, whose borrower text holds no fact name, rule name, code or number.

#### Scenario: Score below 600 declines with the score's negative reason codes

- **GIVEN** rule set version 1, a `live` product, and facts that pass every rule
- **WHEN** the rule set evaluates them with a score of 580 whose negative reasons are `WEAK_CREDIT_RECORD` and `SHORT_EMPLOYMENT`
- **THEN** the outcome is `declined` with the borrower reason codes `WEAK_CREDIT_RECORD` and `SHORT_EMPLOYMENT`
