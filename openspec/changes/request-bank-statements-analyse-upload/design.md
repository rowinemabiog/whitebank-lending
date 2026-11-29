# Design

## Context

- `workflow` owns `cases`, `case_activity` and `case_recommendations`. Staff actions run in one transaction that takes the case row under `pessimistic_write` (`cases.service.ts` `recommend()`).
- Module imports already run `documents → workflow`, `documents → self-service`, `documents → integration-hub` and `self-service → workflow`. `workflow` imports none of them, so anything `documents` needs from a case has to be a `CasesService` method.
- `StatementAnalysisClient` (#55) takes `{ applicantRef, statements: { fileName, contentType, content }[] }` and returns `analysed` (Decimal money, provider mode) or `no-analysis`. It throws `ProviderUnavailable('statement-analysis', reason)` on a timeout, an outage or a malformed reply. `SYN-F2-THIN` returns 54800.00 in 3 of 3 months, one ₱6,000 obligation, average daily balance 18450.00 and 0 returned items. `SYN-OUTAGE` throws `outage`.
- The channel routes use `@Channel()` and `@CurrentChannel()` (tenant plus `X-Customer-Ref`), and answer 404 for another tenant or borrower (`application-status.controller.ts`).
- The staff case page fetches `GET /v1/cases/{id}` and `GET /v1/cases/{id}/documents` in parallel. Its Next action card uses a client `<dialog>` component (`components/recommend-dialog.tsx`) with a server action in `case/[id]/actions.ts`.
- `multer` 2 ships with `@nestjs/platform-express`. `FilesInterceptor` maps multer's `LIMIT_FILE_SIZE` to 413 and its other limits to 400.

## Goals / Non-Goals

**Goals:** the officer's bank statements request, the borrower's status and upload, file checks and storage, the analysis on upload with its history, and the case screen's request button, waiting state, analysis card and uploaded files.

**Non-Goals:** virus scanning, OCR, other document types, reminders, due dates, borrower messages, file download, the document checklist, retention and immutability for uploads, and demo-seed data.

## Decisions

1. **`workflow` owns the request; `documents` owns the files and the analysis** (grill Q1). `workflow-document-requests` and `documents-statement-upload` are two capabilities in one change. Why: `LND-WF-007` belongs to the case and `LND-DOC-001`/`LND-DOC-007` to documents, and the existing import direction allows exactly this without a cycle.
2. **No new case stage** (grill Q2). The case stays in `review`, and "waiting for the borrower" is an open `case_document_requests` row. Why: adding a stage touches both stage checks, the borrower stage map, the stage pill, the case lists and `recommend()`'s 409, and the prototype's strip shows Review anyway.
3. **`case_document_requests`** (workflow entity): `id` uuid, `tenant_id`, `case_id` (composite FK to `cases(id, tenant_id)`, cascade), `document_type` text check `IN ('bank_statements')`, `status` text check `IN ('open','fulfilled')`, `requested_by_user_id` uuid, `requested_by_name` text, `created_at`, `fulfilled_at` nullable. A check ties `fulfilled_at IS NULL` to `status = 'open'`. A partial unique index `UQ_case_document_requests_open` on `(tenant_id, case_id) WHERE status = 'open'` makes one open request per case a database rule.
4. **`POST /v1/cases/{id}/document-requests`** (grill Q4). Body `RequestDocumentsDto { documentType: 'bank_statements' }` (`@IsIn`). Order of checks: role (403), UUID and body (400), the tenant's case (404), then in one transaction: case row locked, stage ≠ `review` → 409, an open request → 409, insert the request, insert activity `Requested bank statements, 3 months` (actor the officer, `review` → `review`). Answers 201 `CaseDocumentRequestDto { id, documentType, status, requestedBy, requestedAt }`.
5. **`recommend()` refuses while a request is open** (grill Q3). Inside its locked transaction, next to the stage re-check, an open request → 409 `The case is waiting for the borrower's documents`. Why there: the lock serialises it with the request route.
6. **Case detail** adds `documentRequest: CaseDocumentRequestDto | null` (the open one).
7. **Exported `CasesService` methods for other modules:**
   - `openRequest(tenantId, applicationId)` → `{ id, documentType } | null`. Self-service and the upload use it.
   - `fulfilRequest(tenantId, applicationId, systemAction, storeInSameTransaction: (tx: EntityManager, requestId: string) => Promise<T>)` → `T`. In one transaction it locks the case, finds the open request (no case or no open request → `ConflictException`), runs the callback so the caller inserts its rows in the same transaction, marks the request `fulfilled`, and inserts activity `Uploaded bank statements in the app` (actor the case's `displayName`) then `systemAction` (actor `System`), both `review` → `review`. A case not in `review` counts as no open request. Why a callback: storing the files and closing the request stay atomic without `workflow` knowing about `documents`' entities (ADR-0001 R2), and the lock makes two simultaneous uploads close the request once.
8. **Borrower status** (grill Q5). `ApplicationStatusService.get` checks `cases.openRequest` when the stage is `submitted`, `review` or `approval` (only `review` can have one). An open request gives `in_review`, `We need a few more documents to review your application.`, next action `upload_bank_statements` labelled `Upload your last 3 months of bank statements`. `NEXT_ACTIONS` gains `upload_bank_statements`.
9. **`application_documents`** (documents entity): `id`, `tenant_id`, `application_id`, `request_id` uuid (no FK: it belongs to `workflow`), `document_type` check `IN ('bank_statements')`, `name` text, `content_type` check `IN ('application/pdf','image/jpeg','image/png')`, `size_bytes` int check `BETWEEN 1 AND 5242880`, `sha256` check `~ '^[0-9a-f]{64}$'`, `content` `bytea`, `uploaded_at`. Index `(tenant_id, application_id, uploaded_at)`. Why `bytea`: there is no object store in dev (grill, the issue's proposal), and 3 × 5 MB per request is small.
10. **`POST /v1/applications/{id}/documents`** (grill Q6, Q7). `@Channel()`, `@ApiConsumes('multipart/form-data')`, body field `type` (`@IsIn(['bank_statements'])`) and up to 3 `files`. Multer runs in memory with `limits: { files: 3, fileSize: 5 MB }`. A small subclass of `FilesInterceptor('files', 3, …)` turns multer's 413 into a 422 (`A file is larger than 5 MB`), so every oversized file is 422 and multer never buffers more than 5 MB + 1 byte per file. Order:
    - multipart shape or more than 3 files (400), oversize (422) from the interceptor
    - type missing or unknown (400, the DTO), then the id (404 as in the status route), then the application of this tenant and customer reference (404); a 400 reveals nothing about the application
    - no file (400)
    - each file's signature (`%PDF-`, `FF D8 FF`, `89 50 4E 47 0D 0A 1A 0A`) → 422 naming the file, and the stored content type comes from the signature
    - `fulfilRequest` with an insert of every file and its sha256 (`node:crypto`). No case or no open request → 409.

    It answers 201 `{ documents: UploadedDocumentDto[] }` (id, documentType, name, contentType, size, sha256, uploadedAt). The uploaded file is typed in the module (`{ originalname; size; buffer }`), so `@types/multer` is not needed.

11. **Analysis runs in the request, before the commit** (grill Q8; moved before the commit after code review). The upload checks for an open request (409), calls `StatementAnalysisClient.analyse({ applicantRef: application.customerRef, statements })`, then calls `fulfilRequest`, whose one transaction stores the files and the analysis row, closes the request and writes both history entries. So the request never closes without its analysis, and no recommendation can slip in between. Only `ProviderUnavailable` is caught and stored as `unavailable` with its reason. Any other error is a bug and answers 500 with nothing stored, so the borrower can retry. The adapter's own timeout (5000 ms default) bounds the wait. Two racing uploads may each call the provider once; the second gets 409. Why not an event: the result is deterministic for e2e tests, and the timeout already bounds the latency.
12. **`statement_analyses`** (documents entity): `id`, `tenant_id`, `application_id`, `request_id`, `outcome` check `IN ('analysed','no_analysis','unavailable')`, `provider_mode` nullable (check null iff `unavailable`), `unavailable_reason` nullable (non-null iff `unavailable`), `average_monthly_salary_credit` numeric(18,2), `months_covered` int, `months_with_salary_credit` int, `recurring_obligations` jsonb (`{ description, monthlyAmount: "6000.00" }[]`, money as strings, ADR-0003), `average_daily_balance` numeric(18,2), `returned_items` int (all nullable, non-null iff `analysed`), `analysed_at`. The latest per application is the one shown (grill Q14). Earlier rows stay.
13. **History entries carry no figures.** Upload: `Uploaded bank statements in the app` by the applicant. Analysis: `Bank statements analysed`, `Bank statements could not be analysed` or `Bank statement analysis unavailable` by `System`. This changes the grill's Q9 wording, which put the salary and obligations into the action. The `workflow-case-tracking` rule says actions never hold the applicant's personal data, and the salary from their statements is personal data, so the figures appear only on the analysis card.
14. **Case documents** (`CaseDocumentsDto`) add `uploads: UploadedDocumentDto[]` (oldest first, no content) and `statementAnalysis: StatementAnalysisDto | null`. `StatementAnalysisDto` has `outcome`, `providerMode`, `unavailableReason`, `analysedAt` and the analysed figures (nullable), with money as decimal strings.
15. **Staff screen** (grill Q10–Q13):
    - `components/request-documents-dialog.tsx` has the "Request documents" button and the "Request documents from the borrower" `<dialog>` (the fixed item `Bank statements, last 3 months`, `The request appears in the borrower's app.`, "Send request", and Cancel). It posts through a `requestDocuments` server action in `actions.ts`, which shows the problem `detail` on refusal.
    - Next action card: officer, `review`, no `documentRequest` → both buttons. Any `documentRequest` → the waiting text for every role, with no buttons.
    - A "Bank statement analysis" card after the Decision card when `statementAnalysis` is set. Rows: salary credits, recurring obligations (sum of the monthly amounts), average daily balance and returned items, money in whole pesos with `peso()`. It has the `MODES` badge unless live, `Analysis unavailable` when unavailable, and `The provider could not analyse these statements.` for no analysis.
    - The Documents card lists uploads (name, `Received` pill) above the generated documents. `No documents yet.` only when both are empty.
16. **Tests.** The API suites are `workflow-document-requests.e2e-spec.ts` and `documents-statement-upload.e2e-spec.ts`, set up like `workflow-recommendation.e2e-spec.ts` (random tenants A and B, `PL`, rule set v1, an officer session, and a channel client per tenant). They upload with supertest `.attach()` from in-memory synthetic buffers (`%PDF-1.4 synthetic`). The staff suites add `referredApplication(request, customerRef)` (which `referredApplicant` now wraps), `requestedStatements(request, referred)` and `uploadedStatements(request, referred, files)` to `e2e/applicants.ts`. Every applicant name keeps the existing `Synthetic Referred Applicant <timestamp>` prefix, not `Synthetic Applicant …`.

## Rejected

- **An `info_requested` case stage.** It is the prototype's model, but it costs a migration of two checks and changes in four modules for a state one row already holds (grill Q2).
- **Workflow storing the analysis on the case and serving it from `GET /v1/cases/{id}`.** `workflow` cannot import `documents` or the analysis types without a cycle, and the case screen already reads `/documents`.
- **Files on disk or in an object store.** There is no store in dev, and disk breaks with more than one API instance.
- **Running the analysis from a domain event.** It is asynchronous for tests and the screen, and the timeout already bounds the inline call.
- **Accepting an upload with no open request.** The borrower would need a request to know what to send, and an orphan upload has no case history to land in (grill Q7).
- **Trusting the declared content type or extension.** Either is trivially spoofed. The signature check is a few lines.
- **Analysis figures in the history action** (see decision 13).

## Risks / Trade-offs

- An upload waits for the analysis, up to the timeout (5 s default). Acceptable for the borrower app, which shows a spinner while it uploads.
- `bytea` rows grow the database by up to 15 MB per request. Retention and object storage arrive with `LND-DOC-006`.
- A race between two uploads costs one extra provider call.
