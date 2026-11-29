# documents-loan-agreement Specification

## Purpose

The loan documents a borrower signs after accepting an offer: the loan agreement, the disclosure statement (core-quoted figures and schedule) and the promissory note, generated from versioned templates, stored immutably with their SHA-256 and labelled with the provider mode. It covers the borrower's e-signature through the channel API with its stored certificate and `AgreementSigned`, recovery from missing documents or lost envelopes, the staff documents list and the case page's Documents card, and the signed demo case `Synthetic Applicant Eleven`.

## Requirements

### Requirement: An accepted offer produces three loan documents (LND-DOC-004)

On `OfferAccepted`, the system SHALL generate, once per application, three HTML documents from versioned templates with merge fields: `loan-agreement.html`, `disclosure-statement.html` and `promissory-note.html`. Each SHALL state the borrower's name, the application id, the product name and the accepted amount, tenor and annual rate, and SHALL be stored with its template version and the SHA-256 of its content. The system SHALL send all three to the borrower in one e-signature envelope.

#### Scenario: Acceptance produces three documents with the synthetic terms merged in

- **GIVEN** the tenant's `PL` product version 1 uses core product `SIM-PL` with fee 1500.00, every provider runs in simulated mode, and borrower `SYN-F1-PRIME` (name `Synthetic Applicant F1`) had an application for 150000.00 over 24 months approved
- **WHEN** the borrower accepts the offer, and a staff user of the tenant with role `officer` lists the case's documents
- **THEN** there are exactly three documents, `loan-agreement.html`, `disclosure-statement.html` and `promissory-note.html`, each with status `sent`, provider mode `simulated`, a template version and a SHA-256
- **AND** each content contains `Synthetic Applicant F1`, the application id, `Personal loan`, `150,000.00`, `24 months` and `14.40%`

#### Scenario: A second acceptance event does not generate again

- **GIVEN** the F1 offer was accepted and its three documents were generated
- **WHEN** `OfferAccepted` is published again for the tenant for that application
- **THEN** the case still has the same three documents with the same ids and hashes

### Requirement: Generated documents are labelled with their provider mode (LND-IH-008)

Each document SHALL carry the provider mode of the core quote it was built from, and the first text its content shows SHALL be `SIMULATED: not a legal document` when that mode is not `live`.

#### Scenario: Simulated documents carry the simulated label

- **GIVEN** every provider runs in simulated mode, and the F1 offer was accepted
- **WHEN** a staff user with role `officer` lists the case's documents
- **THEN** each document has provider mode `simulated`, and the first text each content shows is `SIMULATED: not a legal document`

### Requirement: Disclosure statement from the accepted terms (LND-CMP-002)

The disclosure statement SHALL show the installment, total interest, fee, total cost of credit (total interest plus fee), total repayable, effective interest rate and the offer's disclosure version, and one numbered schedule line per month with its installment, principal, interest and remaining balance, all from a core quote made when the documents are generated.

#### Scenario: Disclosure statement shows core's figures and a 24-line schedule

- **GIVEN** the F1 offer for 150000.00 over 24 months at 14.40 with fee 1500.00 was accepted, and every provider runs in simulated mode
- **WHEN** a staff user with role `officer` lists the case's documents
- **THEN** the disclosure statement contains installment `8,050.00`, total interest `43,200.00`, fee `1,500.00`, total cost of credit `44,700.00`, total repayable `193,200.00`, effective interest rate `28.81%` and disclosure version `TIL-PH-2026.1`
- **AND** it has 24 schedule lines, and line 24 leaves a balance of `0.00`

### Requirement: Stored documents never change and their hashes re-verify (LND-DOC-006)

The store SHALL refuse every change to or deletion of a stored document. Every staff read SHALL recompute each document's SHA-256 from its stored content and report it verified only when it equals the stored hash and, once signed, the certificate's hash for that document.

#### Scenario: Hashes re-verify against the content and the certificate

- **GIVEN** the borrower signed the F1 documents
- **WHEN** a staff user with role `officer` lists the case's documents
- **THEN** each document is verified, and its SHA-256 equals the SHA-256 of its content and the certificate's hash for its name

#### Scenario: A stored document cannot be changed or deleted

- **GIVEN** the F1 documents were generated
- **WHEN** anything tries to change a document's content in the database, and to delete a document
- **THEN** both attempts are refused
- **AND** listing the case's documents still shows three verified documents with the original hashes

### Requirement: The borrower signs the documents (LND-DOC-005)

`POST /v1/applications/{id}/signature` SHALL sign the application's envelope as its borrower, store the certificate, set every document's status to `signed`, return 201 with the certificate (envelope id, signer reference, signing time, provider mode, and each document's name and SHA-256), and publish one `AgreementSigned` for the tenant with the application id and the agreement id. Signing again SHALL return 200 with the same certificate and publish nothing.

#### Scenario: Signing stores a certificate covering all three hashes and publishes AgreementSigned

- **GIVEN** the F1 offer was accepted, its documents were generated, and every provider runs in simulated mode
- **WHEN** the borrower signs
- **THEN** the response is 201 with a certificate labelled `simulated`, signer `SYN-F1-PRIME`, a signing time and the three documents, each with the SHA-256 of its stored content
- **AND** the staff documents list shows each document `signed` with that certificate
- **AND** one `AgreementSigned` is published for the tenant with the application id and an agreement id

#### Scenario: Signing twice returns the same certificate

- **GIVEN** the borrower signed the F1 documents
- **WHEN** the borrower signs again
- **THEN** the response is 200 with the same certificate and signing time, and no second `AgreementSigned` is published

### Requirement: Signing requires the acknowledged, accepted offer (LND-CMP-002)

Signing SHALL return a 409 problem while the application's offer is not accepted, and SHALL store nothing and publish nothing.

#### Scenario: Signing before generation returns 409

- **GIVEN** the F1 application has a pending offer, and every provider runs in simulated mode
- **WHEN** the borrower signs
- **THEN** the response is a 409 problem, the case has no documents, and no `AgreementSigned` is published

### Requirement: Signing recovers missing documents and envelopes (LND-DOC-005)

When the offer is accepted but no documents exist, signing SHALL generate them first. When the documents have no envelope, or the provider no longer knows their envelope, signing SHALL open a new envelope with the same stored documents and sign it. While core banking or the e-signature provider is unavailable, signing SHALL return a 503 problem, sign nothing and publish nothing.

#### Scenario: Signing after a lost envelope still succeeds

- **GIVEN** the F1 documents were generated, and the e-signature provider no longer knows their envelope
- **WHEN** the borrower signs
- **THEN** the response is 201 with a certificate covering the three stored documents' hashes, and one `AgreementSigned` is published

#### Scenario: Signing generates documents that are missing

- **GIVEN** the F1 offer is accepted but its documents were never generated
- **WHEN** the borrower signs
- **THEN** the response is 201, the case has three signed documents, and the case moves to `booking`

#### Scenario: E-signature outage returns 503 and signs nothing

- **GIVEN** every provider runs in simulated mode, and borrower `SYN-OUTAGE` accepted an approved offer, so the documents were generated without an envelope
- **WHEN** the borrower signs
- **THEN** the response is a 503 problem, the documents are still `generated`, and no `AgreementSigned` is published

### Requirement: Signing for its own borrower and tenant only (LND-NFR-007)

`POST /v1/applications/{id}/signature` SHALL return a 404 problem to a channel caller of another tenant, to a caller whose customer reference is not the application's, and for an unknown application, and SHALL sign nothing and publish nothing.

#### Scenario: Another tenant or borrower cannot sign

- **GIVEN** the F1 application of tenant A has generated, unsigned documents
- **WHEN** a channel client of tenant B signs it, and a channel client of tenant A signs it with customer reference `SYN-OTHER-001`
- **THEN** both responses are 404 problems, the documents are still `sent`, and no `AgreementSigned` is published

### Requirement: Staff list a case's documents (LND-DOC-006)

`GET /v1/cases/{id}/documents` SHALL return the case's documents, each with its id, name, template version, status (`generated`, `sent` or `signed`), provider mode, SHA-256, verified flag, generation time and content, and the certificate once signed, or no certificate. A case without documents SHALL return an empty list. Only roles `branch`, `officer`, `approver` and `compliance` SHALL read it; any other role SHALL get a 403 problem. Another tenant's case SHALL get a 404 problem.

#### Scenario: A case without documents returns an empty list

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user lists the documents of `Synthetic Applicant Three`
- **THEN** the response is 200 with no documents and no certificate

#### Scenario: A role without access gets 403 on case documents

- **GIVEN** the demo seed has run, and the seeded user `ops` is signed in
- **WHEN** the user lists the documents of `Synthetic Applicant Eleven`
- **THEN** the response is a 403 problem

#### Scenario: Another tenant's case documents return 404

- **GIVEN** tenant B has a case with signed documents, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user lists the documents of tenant B's case
- **THEN** the response is a 404 problem

### Requirement: Documents card on the case page (LND-DOC-006)

The staff `case` page SHALL show a Documents card listing each generated document's name, a status (`Generated` before an envelope is open, `Sent for signature` once it is; `Signed`, or `Acknowledged` for the disclosure statement, after), its provider mode label, the first 12 characters of its SHA-256 marked verified or `Hash mismatch`, and, once signed, the signing time and envelope id. Uploaded statements SHALL appear as `Received`. With neither, it SHALL show `No documents yet.`

#### Scenario: Case page shows the signed documents labelled simulated

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case of `Synthetic Applicant Eleven`
- **THEN** the Documents card lists the loan agreement and promissory note as `Signed` and the disclosure statement as `Acknowledged`, each labelled `Simulated` with a verified hash
- **AND** it shows the signing time and envelope id

#### Scenario: Case page without documents says so

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case of `Synthetic Applicant Three`
- **THEN** the Documents card shows `No documents yet.`

### Requirement: Signed demo case (LND-DOC-005)

Outside production, the demo seed SHALL submit `Synthetic Applicant Eleven` as the F1 persona `SYN-F1-PRIME` (CIF `SYN-F1-PRIME`, ₱150,000 over 24 months, declared monthly income ₱78,000, mobile), accept its offer from channel `mobile` and sign its documents, so the case ends in `booking` with three signed documents. Running the seed again SHALL submit, accept and sign nothing again.

#### Scenario: Demo seed signs the F1 documents of Synthetic Applicant Eleven once

- **GIVEN** the demo seed has run
- **WHEN** the demo seed runs again, and the seeded user `officer` lists the documents of `Synthetic Applicant Eleven`
- **THEN** there is one `Synthetic Applicant Eleven` case, in stage `booking`, with three signed documents and one certificate
