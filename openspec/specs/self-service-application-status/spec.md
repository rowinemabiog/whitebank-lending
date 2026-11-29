# self-service-application-status Specification

## Purpose

The borrower's application status in the WhiteBank apps: a plain-language stage, message and next action that follow the workflow case stage without exposing internal stages, and, for a decline, the decision's borrower-safe reason codes with their borrower text. It never shows a score, grade, rule or screening detail, and only the application's own tenant and borrower can read it.

## Requirements

### Requirement: Status while reviewed or offered (LND-SS-001)

`GET /v1/applications/{id}/status` SHALL return the application id, stage, message, next action (code and label, or none) and reasons (empty unless declined). With no case, or a case in `submitted`, `review` or `approval`, it SHALL be stage `in_review`, message `Your application is being reviewed.`, no next action, unless a document request is open. In `offer`, it SHALL be stage `offer_ready`, message `Your loan offer is ready.`, next action `review_offer` labelled `Review your offer`.

#### Scenario: A submitted application shows being reviewed

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, borrower `SYN-CUST-WAIT` has an application with no case yet, and borrower `SYN-FRAUD-HIGH` submitted an application that was referred
- **WHEN** each borrower asks for their application's status
- **THEN** both responses are 200 with stage `in_review`, message `Your application is being reviewed.`, no next action and no reasons

#### Scenario: An approved application shows its offer is ready

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F1-PRIME` submitted an application for 150000.00 over 24 months that was approved
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `offer_ready`, message `Your loan offer is ready.`, next action `review_offer` labelled `Review your offer`, and no reasons

#### Scenario: A case waiting for an approver still shows being reviewed

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F2-THIN` submitted an application that was referred and that an officer recommended, so its case is in `approval`
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `in_review`, message `Your application is being reviewed.`, no next action and no reasons

### Requirement: Status after acceptance (LND-SS-001)

With a case in `documentation`, the status SHALL be stage `signing`, message `You accepted your offer.`, next action `sign_agreement` labelled `Sign your loan agreement`. In `booking` or `pending_checker`, stage `preparing_loan`, message `We're setting up your loan.`. In `disbursed`, stage `disbursed`, message `Your loan has been released to your account.`. Neither of the last two has a next action.

#### Scenario: An accepted offer moves the status through to disbursed

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F1-PRIME` has an approved application
- **WHEN** the borrower accepts the offer and asks for the status, then `AgreementSigned` is published and they ask again, then `BookingSubmitted` and they ask again, then `LoanBooked` and they ask again
- **THEN** the stages are `signing` with next action `sign_agreement` labelled `Sign your loan agreement`, then `preparing_loan`, `preparing_loan` and `disbursed`, the last three with no next action

### Requirement: A decline is explained with borrower-safe reasons (LND-DEC-007)

A declined application's status SHALL be stage `declined`, message `We're sorry, we can't approve your application at this time.`, no next action, and SHALL list each borrower reason code of its decision with its borrower text. With no such codes (an approver's decline), it SHALL list `POLICY_REQUIREMENTS_NOT_MET`. `POLICY_REQUIREMENTS_NOT_MET` SHALL read `Your application does not meet our current lending requirements.`, and each score reason SHALL read as its borrower text.

#### Scenario: F6 decline shows a respectful message and reason

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F6-SANCTIONS` submitted an application for 50000.00 over 12 months that was declined
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `declined`, message `We're sorry, we can't approve your application at this time.`, no next action, and one reason: code `POLICY_REQUIREMENTS_NOT_MET` with text `Your application does not meet our current lending requirements.`

#### Scenario: A staff decline shows the generic reason and no rationale

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F2-THIN` submitted an application that was referred, an officer recommended `decline` with reason code `HIGHER_RISK` and rationale `Obligations too high`, and an approver declined it
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `declined`, message `We're sorry, we can't approve your application at this time.`, no next action, and one reason: code `POLICY_REQUIREMENTS_NOT_MET` with text `Your application does not meet our current lending requirements.`
- **AND** the response body contains neither `Obligations too high` nor `HIGHER_RISK`

### Requirement: No internal scoring or screening details (LND-AIS-003)

The status SHALL hold no score, grade, probability of default, rule name, trigger or screening detail.

#### Scenario: Status holds no score, grade or sanctions wording

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F1-PRIME` has an approved application and borrower `SYN-F6-SANCTIONS` a declined one
- **WHEN** each borrower asks for their application's status
- **THEN** neither response body contains `score`, `grade`, `sanction`, `AML`, `OFAC` or `screening`, in any letter case

### Requirement: Status for its own borrower and tenant only (LND-NFR-007)

`GET /v1/applications/{id}/status` SHALL return a 404 problem for an unknown application, to a channel caller of another tenant, and to a caller whose customer reference is not the application's.

#### Scenario: Another tenant or borrower cannot read the status

- **GIVEN** borrower `SYN-F1-PRIME` of tenant A has an approved application
- **WHEN** a channel client of tenant B asks for that application's status, and a channel client of tenant A does the same with customer reference `SYN-OTHER-001`
- **THEN** both responses are 404 problems

#### Scenario: Unknown application returns 404

- **GIVEN** a channel client of the tenant with customer reference `SYN-F1-PRIME`
- **WHEN** it asks for the status of an application id that does not exist
- **THEN** the response is a 404 problem

### Requirement: Status while documents are requested (LND-WF-007)

While the case has an open document request, the status SHALL be stage `in_review`, message `We need a few more documents to review your application.`, next action `upload_bank_statements` labelled `Upload your last 3 months of bank statements`, and no reasons.

#### Scenario: An open document request asks the borrower to upload statements

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `in_review`, message `We need a few more documents to review your application.`, next action `upload_bank_statements` labelled `Upload your last 3 months of bank statements`, and no reasons
