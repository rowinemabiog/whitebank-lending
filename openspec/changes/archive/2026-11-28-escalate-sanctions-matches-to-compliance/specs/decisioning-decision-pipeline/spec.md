## MODIFIED Requirements

### Requirement: Sanctions match is escalated (LND-CMP-005)

When AML screening returns a match, the system SHALL publish one `ScreeningMatchFound` for the tenant with the application id, the applicant's display name, the decision record id as the screening result id, list type `sanctions`, and each match's list name and summary.

#### Scenario: Sanctions persona is declined by knockout, not scored, and escalated

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** `ApplicationSubmitted` is published for the tenant for applicant reference `SYN-F6-SANCTIONS`, aged 52, amount 50000.00 over 12 months
- **THEN** the decision record has outcome `declined`, no score and no grade, and its sanctions rule failed
- **AND** `DecisionMade` is published with outcome `declined`, no grade, no recommended terms and the reason codes `POLICY_REQUIREMENTS_NOT_MET` only
- **AND** one `ScreeningMatchFound` is published for the tenant with the application id, the submitted display name, the decision record id, list type `sanctions` and one match with list name `OFAC SDN (simulated)` and summary `94% name match (synthetic)`
