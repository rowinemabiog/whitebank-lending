## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Status while documents are requested (LND-WF-007)

While the case has an open document request, the status SHALL be stage `in_review`, message `We need a few more documents to review your application.`, next action `upload_bank_statements` labelled `Upload your last 3 months of bank statements`, and no reasons.

#### Scenario: An open document request asks the borrower to upload statements

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower asks for the application's status
- **THEN** the response is 200 with stage `in_review`, message `We need a few more documents to review your application.`, next action `upload_bank_statements` labelled `Upload your last 3 months of bank statements`, and no reasons
