# documents-statement-upload Specification

## Purpose

The borrower's upload of the requested bank statements (F2 steps 04–05) from the WhiteBank apps: 1 to 3 PDF, JPEG or PNG files of at most 5 MB, judged by file signature and stored with their SHA-256. The upload answers the open document request, runs statement analysis (`integration-hub-statement-analysis`) and stores the result with the files, analysed, no analysis or unavailable, so an outage never loses an upload. Staff see the uploads and the analysis, labelled with its provider mode, on the case screen. Only the application's own tenant and borrower can upload.

## Requirements

### Requirement: Borrower uploads the requested bank statements (LND-DOC-001)

`POST /v1/applications/{id}/documents` SHALL take a multipart form with a document type, which SHALL be `bank_statements`, and 1 to 3 files. It SHALL store each file with its name, content type, size and content SHA-256, close the application's open request, and answer 201 with each document's id, name, type, content type, size and SHA-256, and no analysis figures. A missing or unknown document type, no file, or more than 3 files SHALL get a 400 problem that stores nothing.

#### Scenario: Borrower uploads statements and the request closes

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower uploads 3 PDF files as `bank_statements`
- **THEN** the response is 201 with 3 documents, each with document type `bank_statements`, content type `application/pdf`, its size and the SHA-256 of its content
- **AND** the case has no open request, and the borrower's status has no next action

#### Scenario: A malformed upload is refused and nothing is stored

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower uploads 4 PDF files, then no file, then one PDF as type `payslip`
- **THEN** each response is a 400 problem, no document is stored for the application, and the request is still open

### Requirement: Only PDF, JPEG or PNG files up to 5 MB are accepted (LND-DOC-001)

Each file SHALL be a PDF, JPEG or PNG judged by its content's file signature, not its name or declared content type, and SHALL be at most 5 MB (5,242,880 bytes). An upload with any other file SHALL get a 422 problem naming the reason, store none of its files and leave the request open.

#### Scenario: A wrong format is refused and nothing is stored

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower uploads one PDF and one plain-text file named `statement.pdf` as `bank_statements`
- **THEN** the response is a 422 problem, no document is stored for the application, and the request is still open

#### Scenario: An oversized file is refused and nothing is stored

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower uploads a 5,242,881-byte PDF as `bank_statements`
- **THEN** the response is a 422 problem, no document is stored for the application, and the request is still open

### Requirement: Uploads answer an open request only (LND-WF-007)

An upload for an application whose case has no open request SHALL get a 409 problem and store nothing.

#### Scenario: An upload without an open request returns 409

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and borrower `SYN-F2-THIN` has a referred application with no request
- **WHEN** the borrower uploads one PDF as `bank_statements`
- **THEN** the response is a 409 problem, and no document is stored for the application

### Requirement: Uploads for their own borrower and tenant only (LND-NFR-007)

`POST /v1/applications/{id}/documents` SHALL return a 404 problem and store nothing for an unknown application, for a channel caller of another tenant, and for a caller whose customer reference is not the application's.

#### Scenario: Another tenant or borrower cannot upload

- **GIVEN** an officer of tenant A requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** a channel client of tenant B uploads one PDF to that application, and a channel client of tenant A does the same with customer reference `SYN-OTHER-001`
- **THEN** both responses are 404 problems, no document is stored for the application, and the request is still open

### Requirement: The upload is analysed and the result stored (LND-DOC-007)

Before the upload is stored, the system SHALL ask the statement analysis provider to analyse the files for the application's customer reference, and SHALL store the result on the case together with the files: analysed (with its figures and provider mode), no analysis (with its provider mode), or unavailable (with the unavailable reason). A provider failure SHALL NOT fail the upload: it SHALL still answer 201 and keep the files.

#### Scenario: F2 statements are analysed and labelled simulated

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application, and the borrower uploaded 3 PDF files
- **WHEN** the officer lists the case's documents
- **THEN** the statement analysis is analysed, labelled `simulated`, with average monthly salary credit `"54800.00"` in 3 of 3 months covered, one recurring obligation of `"6000.00"`, average daily balance `"18450.00"` and 0 returned items

#### Scenario: Statements the provider cannot analyse are stored as no analysis

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-FRAUD-HIGH`'s referred application
- **WHEN** the borrower uploads one PDF as `bank_statements`, and the officer lists the case's documents and opens the case detail
- **THEN** the upload response is 201, the statement analysis is no analysis labelled `simulated`, and the last activity is `Bank statements could not be analysed` by `System`

#### Scenario: An analysis outage keeps the upload

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-OUTAGE`'s referred application
- **WHEN** the borrower uploads one PDF as `bank_statements`, and the officer lists the case's documents
- **THEN** the upload response is 201, the case's documents list the uploaded file, and the statement analysis is unavailable with reason `outage` and no provider mode

### Requirement: The upload and its analysis are recorded in the case history (LND-WF-011)

An upload SHALL add an activity entry with the case's applicant display name as actor and action `Uploaded bank statements in the app`, then one with actor `System` and action `Bank statements analysed`, `Bank statements could not be analysed` (no analysis) or `Bank statement analysis unavailable`. Both SHALL have stage before and after `review`, and neither SHALL contain an analysis figure.

#### Scenario: The upload and the analysis appear in the case history

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, every provider runs in simulated mode, and an officer requested bank statements on borrower `SYN-F2-THIN`'s referred application
- **WHEN** the borrower uploads 3 PDF files as `bank_statements`, and the officer opens the case detail
- **THEN** the last two activities are `Uploaded bank statements in the app` by the case's applicant display name, then `Bank statements analysed` by `System`, each with stage before and after `review`
- **AND** no activity contains `54,800` or `54800`

### Requirement: Case documents include the uploads and the latest analysis (LND-DOC-007)

`GET /v1/cases/{id}/documents` SHALL also return the case's uploads (id, document type, name, content type, size, SHA-256 and upload time, never the content) and its latest statement analysis, or none: outcome (`analysed`, `no_analysis` or `unavailable`), provider mode (none when unavailable), unavailable reason, analysis time and, when analysed, the statement analysis result's figures, money as decimal strings.

#### Scenario: A case without uploads has no analysis

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user lists the documents of `Synthetic Applicant Two`
- **THEN** the response is 200 with no uploads and no statement analysis

### Requirement: Statement analysis and uploads on the case screen (LND-DOC-007, LND-IH-008)

When a case has a statement analysis, the staff `case` screen SHALL show a "Bank statement analysis" card. Analysed: salary credits (`₱<salary> monthly, <with salary> of <covered> months`), recurring obligations (monthly total), average daily balance and returned items, in whole pesos, badged "Simulated" or "Sandbox" unless live. No analysis: `The provider could not analyse these statements.` Unavailable: `Analysis unavailable`.

#### Scenario: The case screen shows the F2 analysis labelled simulated

- **GIVEN** the seeded tenant has a referred `SYN-F2-THIN` case on which the seeded user `officer` requested bank statements and the borrower uploaded 3 PDF files, and `officer` is signed in
- **WHEN** they open the case
- **THEN** the "Bank statement analysis" card shows a "Simulated" badge, salary credits `₱54,800 monthly, 3 of 3 months`, recurring obligations `₱6,000 monthly`, average daily balance `₱18,450` and returned items `0`
- **AND** the Documents card lists the 3 files as `Received`, and the Next action card has the "Recommend decision" button

#### Scenario: The case screen shows Analysis unavailable after an outage

- **GIVEN** the seeded tenant has a referred `SYN-OUTAGE` case on which the seeded user `officer` requested bank statements and the borrower uploaded one PDF, and `officer` is signed in
- **WHEN** they open the case
- **THEN** the "Bank statement analysis" card says `Analysis unavailable` with no badge, and the Documents card lists the file as `Received`
