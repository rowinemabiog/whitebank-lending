# workflow-document-requests Specification

## Purpose

The loan officer's request for more documents from the borrower of a referred case (F2 step 03): today 3 months of bank statements. One request may be open per case, only while the case is in `review`. It is recorded in the case history, returned on case detail, and holds back the officer's recommendation until the borrower answers. The staff `case` screen has a "Request documents" button for officers and shows "Waiting for the borrower" while a request is open. The borrower's status asks for the upload (`self-service-application-status`).

## Requirements

### Requirement: Officer requests bank statements on a case in review (LND-WF-007)

`POST /v1/cases/{id}/document-requests` SHALL take a document type, which SHALL be `bank_statements`, and open a request on the case for 3 months of bank statements. On success the system SHALL store the request with the officer, the time and status `open`, keep the case in stage `review`, and answer 201 with the request's id, document type, status, requesting user's display name and time. A missing or unknown document type SHALL get a 400 problem.

#### Scenario: Officer requests bank statements on a referred case

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F2-THIN` application was referred, so its case is in stage `review`
- **WHEN** the user requests `bank_statements` on that case
- **THEN** the response is 201 with document type `bank_statements`, status `open` and the user's display name
- **AND** the case is still in stage `review`

#### Scenario: An unknown document type is refused

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a referred case in stage `review`
- **WHEN** the user requests `payslip` on that case
- **THEN** the response is a 400 problem, and the case has no open request

### Requirement: One open request, only on a case in review (LND-WF-007)

A case SHALL have at most one open request. A request on a case that already has one, or on a case not in stage `review`, SHALL get a 409 problem and change nothing. Once the borrower's upload closes the request, the officer MAY open a new one.

#### Scenario: A second request while one is open returns 409

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and the user already requested bank statements on tenant A's referred case
- **WHEN** the user requests `bank_statements` on it again
- **THEN** the response is a 409 problem, and the case has one open request

#### Scenario: A case not in review returns 409 for a request

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F1-PRIME` application was approved, so its case is in stage `offer`
- **WHEN** the user requests `bank_statements` on that case
- **THEN** the response is a 409 problem, and the case has no request

### Requirement: The request is recorded in the case history (LND-WF-011)

Opening a request SHALL add one activity entry with the officer's display name as actor, action `Requested bank statements, 3 months`, stage before `review` and stage after `review`.

#### Scenario: The request appears in the case history

- **GIVEN** a staff user of tenant A with role `officer` and display name `Synthetic Officer One` is signed in, and tenant A has a referred case in stage `review`
- **WHEN** the user requests `bank_statements` on that case and opens the case detail
- **THEN** the last activity has actor `Synthetic Officer One`, action `Requested bank statements, 3 months`, stage before `review` and stage after `review`

### Requirement: Only officers request documents, only on their tenant's cases (LND-WF-007)

Only role `officer` SHALL call `POST /v1/cases/{id}/document-requests`. Any other role SHALL get a 403 problem, and a request without a valid staff token a 401 problem. An unknown case or another tenant's case SHALL get a 404 problem and change nothing.

#### Scenario: Approver and ops users get 403 requesting documents

- **GIVEN** the demo seed has run, and the seeded users `approver` and `ops` are signed in
- **WHEN** each requests `bank_statements` on `Synthetic Applicant Two`
- **THEN** both responses are 403 problems, and the case has no open request

#### Scenario: Another tenant's case returns 404 for a request

- **GIVEN** tenant B has a referred case in stage `review`, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user requests `bank_statements` on tenant B's case
- **THEN** the response is a 404 problem, and tenant B's case has no request

### Requirement: Case detail returns the open request (LND-WF-007)

`GET /v1/cases/{id}` SHALL return the case's open request (id, document type, status, requesting user's display name and time), or none when no request is open.

#### Scenario: Case detail shows the open request

- **GIVEN** a staff user of tenant A with role `officer` and display name `Synthetic Officer One` is signed in, and the user requested bank statements on tenant A's referred case
- **WHEN** the user opens that case's detail
- **THEN** the document request has document type `bank_statements`, status `open` and requested by `Synthetic Officer One`

### Requirement: Request documents on the case screen (LND-WF-007)

On a case in `review` with no open request, an officer's "Next action" card on the staff `case` screen SHALL have a "Request documents" button next to "Recommend decision". It SHALL open a "Request documents from the borrower" dialog that names `Bank statements, last 3 months`, says the request appears in the borrower's app, and has "Send request". A refusal SHALL show its reason in the dialog and leave the case without a request.

#### Scenario: Officer requests bank statements from the case screen

- **GIVEN** the seeded tenant has a referred `SYN-F2-THIN` case in stage `review`, and the seeded user `officer` (Paolo Tan) is signed in
- **WHEN** they open the case, choose "Request documents" and choose "Send request"
- **THEN** the Next action card says `Waiting for the borrower. Requested: Bank statements, 3 months.` with no "Recommend decision" or "Request documents" button, Review is still the current stage, and the history lists `Requested bank statements, 3 months` by Paolo Tan first

#### Scenario: An approver sees no request button

- **GIVEN** the demo seed has run, and the seeded user `approver` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant Two`
- **THEN** the case screen shows no "Request documents" button

### Requirement: The case screen shows the open request (LND-WF-007)

While a request is open, the Next action card SHALL say `Waiting for the borrower. Requested: Bank statements, 3 months.` to every role, with no buttons.

#### Scenario: An open request shows the waiting message

- **GIVEN** the seeded tenant has a referred `SYN-F2-THIN` case on which the seeded user `officer` requested bank statements, and the seeded user `approver` is signed in
- **WHEN** they open the case
- **THEN** the Next action card says `Waiting for the borrower. Requested: Bank statements, 3 months.` with no buttons
