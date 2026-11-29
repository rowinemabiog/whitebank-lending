# Proposal

## Why

F2 steps 03–05: the loan officer reviewing Joel's referred thin-file case asks for 3 months of bank statements, the request appears in Joel's app, Joel uploads them, and statement analysis confirms a ₱54,800 salary before the officer recommends a counter-offer. Today the officer can only recommend, the borrower's status has no way to ask for anything, the API accepts no upload, and the statement analysis adapter from #55 has no caller. This change, issue #57, delivers the document request for `LND-WF-007`, the upload's type, size and format checks for `LND-DOC-001`, and the analysis on the case for `LND-DOC-007`.

## What Changes

- **`POST /v1/cases/{id}/document-requests`** (`workflow`, `@Roles('officer')`). It takes `{ "documentType": "bank_statements" }` and opens a request on a case in `review` with no open request (409 otherwise). History gets `Requested bank statements, 3 months` by the officer. The case stays in `review`; there is no new stage. Case detail returns the open request.
- **Recommending waits for the borrower.** `POST /v1/cases/{id}/recommendation` returns 409 while a request is open.
- **Borrower status.** While a request is open, the status stays `in_review` with the message `We need a few more documents to review your application.` and the next action `upload_bank_statements` labelled `Upload your last 3 months of bank statements`.
- **`POST /v1/applications/{id}/documents`** (`documents`, channel client). It takes `multipart/form-data` with `type=bank_statements` and 1 to 3 `files`. Each file must be a PDF, JPEG or PNG by its file signature and at most 5 MB; anything else is 422 and stores nothing. With no open request it returns 409. It stores each file in Postgres with its SHA-256, closes the request, and adds `Uploaded bank statements in the app` to the history, with the applicant as actor. It answers 201 with each document's id, name, type, content type, size and SHA-256.
- **Statement analysis on upload.** After the upload commits, the same request calls the statement analysis adapter with the application's customer reference. It stores the result as `analysed`, `no-analysis` or `unavailable` with the reason, and adds a `System` history entry. An outage never fails the upload.
- **Case documents.** `GET /v1/cases/{id}/documents` adds the uploads (no content) and the latest statement analysis.
- **Staff `case` screen.** On a `review` case with no open request, the officer's Next action card gets a "Request documents" button that opens a "Request documents from the borrower" dialog. While a request is open, the card says `Waiting for the borrower. Requested: Bank statements, 3 months.` with no buttons. A "Bank statement analysis" card shows salary credits, recurring obligations, average daily balance and returned items, badged with the provider mode. It shows `Analysis unavailable` on an outage. The Documents card lists each uploaded statement as `Received`.

## Capabilities

### New Capabilities

- `workflow-document-requests`: the officer's request for bank statements on a case in review, one open request at a time, its history entry, roles and tenancy, the open request in case detail, and the request button, dialog and waiting state on the case screen.
- `documents-statement-upload`: the borrower's statement upload with its type, format and size checks, storage with SHA-256, closing the request, the statement analysis it triggers and stores, its history entries, the uploads and analysis in case documents, and the analysis card and uploaded files on the case screen.

### Modified Capabilities

- `self-service-application-status`: "Status while reviewed or offered" gains the open-request message and the `upload_bank_statements` next action.
- `workflow-recommendation`: "Only officers recommend, only on their tenant's cases in review" returns 409 while a document request is open. "Only officers can recommend from the case screen" hides the button while a request is open.
- `workflow-recommendation` also modifies "Recommend a decision on the case screen": the button needs no open document request.
- `documents-loan-agreement`: "Documents card on the case page" also lists uploaded statements as `Received`, and says `No documents yet.` only without documents or uploads.
- `workflow-case-view`: "Case screen shows the case and its history" allows the request button as a second action.
- `workflow-case-tracking`: "Every transition is recorded in the case activity" also records staff and borrower actions that keep the stage, with the applicant's display name as actor for a borrower action.

## Impact

- **Nest modules:**
  - `workflow`: new `case_document_requests` entity, route, `requestDocuments` and the open-request read, the 409 in `recommend`, and the open request on case detail. It exports `CasesService` methods for `documents` to find the open request, close it and add the upload and analysis history entries.
  - `documents`: new `application_documents` and `statement_analyses` entities, the channel upload route, the analysis call through `StatementAnalysisClient` (`IntegrationHubModule` is already imported), and the extended case documents response.
  - `self-service`: `application-status.service.ts` reads the open request from `CasesService`.
  - `integration-hub`: no change. `StatementAnalysisClient` already exists.
- **Module direction:** `documents` already imports `workflow` and `self-service`, and `self-service` imports `workflow`. Nothing new flows into `workflow`, so no cycle.
- **Database:** one migration that creates `case_document_requests`, `application_documents` (content in `bytea`) and `statement_analyses`, all tenant-scoped (ADR-0002).
- **API contract:** two new routes, `documentRequest` on case detail, `uploads` and `statementAnalysis` on case documents, and a new next action code.
- **Staff app:** `app/(shell)/case/[id]/page.tsx` and `actions.ts`, plus a new request dialog component.
- **Dependencies:** none. `multer` already comes with `@nestjs/platform-express`. The uploaded file's shape is typed in the module, so `@types/multer` is not needed.

## Out of scope

- Virus scanning, OCR (`LND-DOC-002`), other document types, a borrower message or due date on the request, reminders and SLA timers.
- Downloading an uploaded file, the document checklist (`LND-DOC-003`), and immutable storage with retention for uploads (`LND-DOC-006`).
- A demo-seed request or upload: `Synthetic Applicant Two` stays in `review` with no request.
- The borrower apps themselves (not in this repo).
