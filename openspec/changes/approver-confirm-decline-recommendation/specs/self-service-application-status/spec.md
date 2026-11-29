## MODIFIED Requirements

### Requirement: A decline is explained with borrower-safe reasons (LND-DEC-007)

A declined application's status SHALL be stage `declined`, message `We're sorry, we can't approve your application at this time.`, no next action, and SHALL list each borrower reason code of its decision with its borrower text. When the decision has no borrower reason codes, as for a referred application an approver declined, it SHALL list `POLICY_REQUIREMENTS_NOT_MET`. `POLICY_REQUIREMENTS_NOT_MET` SHALL read `Your application does not meet our current lending requirements.`, and each score reason SHALL read as its borrower text.

#### Scenario: F6 decline shows a respectful message and reason

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F6-SANCTIONS` submitted an application for 50000.00 over 12 months that was declined
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `declined`, message `We're sorry, we can't approve your application at this time.`, no next action, and one reason: code `POLICY_REQUIREMENTS_NOT_MET` with text `Your application does not meet our current lending requirements.`

#### Scenario: A staff decline shows the generic reason and no rationale

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F2-THIN` submitted an application that was referred, an officer recommended `decline` with reason code `HIGHER_RISK` and rationale `Obligations too high`, and an approver declined it
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `declined`, message `We're sorry, we can't approve your application at this time.`, no next action, and one reason: code `POLICY_REQUIREMENTS_NOT_MET` with text `Your application does not meet our current lending requirements.`
- **AND** the response body contains neither `Obligations too high` nor `HIGHER_RISK`
