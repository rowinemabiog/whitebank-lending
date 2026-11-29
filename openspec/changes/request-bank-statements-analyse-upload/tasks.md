# Tasks

## 1. Schema and contracts

- [x] 1.1 Add the `CaseDocumentRequest` entity to `workflow/case.entity.ts` (design decision 3). Add `ApplicationDocument` and `StatementAnalysisRecord` entities in `documents/statement.entity.ts` (design decisions 9 and 12). Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateStatementUploads`. Hand-add the partial unique index if TypeORM did not generate its `WHERE`. Verify: the migration only creates the three tables, their checks, FKs and indexes, and `migration:revert` then `migration:run` succeeds on `whitebank_lending_57`.
- [x] 1.2 Add the DTOs: `RequestDocumentsDto`, `CaseDocumentRequestDto` and `documentRequest` on `CaseDetailDto` (`cases.controller.ts`); `UploadStatementsDto`, `UploadedDocumentDto`, `UploadedDocumentsDto`, `StatementAnalysisDto` and `uploads`/`statementAnalysis` on `CaseDocumentsDto` (`documents`); `upload_bank_statements` in `NEXT_ACTIONS`. Verify: typecheck passes.

## 2. Implementation

- [x] 2.1 In `workflow/cases.service.ts`, add `requestDocuments(staff, caseId, documentType)` (design decision 4), the open-request 409 in `recommend()` (design decision 5), the open request in `get()`, and the exported `openRequest` and `fulfilRequest` (design decision 7). Verify: lint, including module boundaries, passes.
- [x] 2.2 In `cases.controller.ts`, add `POST :id/document-requests` (`@Roles('officer')`, 201, documented 400/403/404/409), map `documentRequest` into case detail, and add the 409 description on the recommendation route. Verify: lint and typecheck pass.
- [x] 2.3 In `self-service/application-status.service.ts`, show the open-request status and next action (design decision 8). Verify: typecheck passes.
- [x] 2.4 In `documents`, add the channel upload controller with the 422-mapping files interceptor, the signature check, `fulfilRequest` storage with sha256, and the analysis call, stored with the files in `fulfilRequest` (design decisions 10, 11 and 13). Extend `CaseDocumentsController.list` with uploads and the latest analysis (design decision 14). Verify: lint and typecheck pass.
- [x] 2.5 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the two routes, the new DTOs and fields, and the next action value.
- [x] 2.6 After `pnpm --filter @whitebank-lending/staff gen:api`: add `components/request-documents-dialog.tsx` and the `requestDocuments` server action, the waiting state in the Next action card, the "Bank statement analysis" card, and uploads in the Documents card (design decision 15). Verify: staff lint, typecheck and build pass.

## 3. Document request scenarios (`apps/api/test/workflow-document-requests.e2e-spec.ts`)

Set up as in design decision 16.

- [x] 3.1 Add the e2e test `Officer requests bank statements on a referred case`. Verify: it passes.
- [x] 3.2 Add the e2e test `An unknown document type is refused`. Verify: it passes.
- [x] 3.3 Add the e2e test `A second request while one is open returns 409`. Verify: it passes.
- [x] 3.4 Add the e2e test `A case not in review returns 409 for a request`. Verify: it passes.
- [x] 3.5 Add the e2e test `The request appears in the case history`. Verify: it passes.
- [x] 3.6 Add the e2e test `Approver and ops users get 403 requesting documents` (seeded users, seeded `Synthetic Applicant Two`). Verify: it passes.
- [x] 3.7 Add the e2e test `Another tenant's case returns 404 for a request`. Verify: it passes.
- [x] 3.8 Add the e2e test `Case detail shows the open request`. Verify: it passes.

## 4. Upload scenarios (`apps/api/test/documents-statement-upload.e2e-spec.ts`)

- [x] 4.1 Add the e2e test `Borrower uploads statements and the request closes`. Verify: it passes.
- [x] 4.2 Add the e2e test `A wrong format is refused and nothing is stored`. Verify: it passes.
- [x] 4.3 Add the e2e test `An oversized file is refused and nothing is stored`. Verify: it passes.
- [x] 4.4 Add the e2e test `An upload without an open request returns 409`. Verify: it passes.
- [x] 4.5 Add the e2e test `Another tenant or borrower cannot upload`. Verify: it passes.
- [x] 4.6 Add the e2e test `F2 statements are analysed and labelled simulated`. Verify: it passes.
- [x] 4.7 Add the e2e test `An analysis outage keeps the upload` (`SYN-OUTAGE`). Verify: it passes.
- [x] 4.8 Add the e2e test `The upload and the analysis appear in the case history`. Verify: it passes.
- [x] 4.10 Add the e2e test `Statements the provider cannot analyse are stored as no analysis` (`SYN-FRAUD-HIGH`). Verify: it passes.
- [x] 4.11 Add the e2e test `A malformed upload is refused and nothing is stored`. Verify: it passes.
- [x] 4.9 Add the e2e test `A case without uploads has no analysis` (seeded data). Verify: it passes.

## 5. Modified-capability scenarios

- [x] 5.1 In `apps/api/test/self-service-application-status.e2e-spec.ts`, add the e2e test `An open document request asks the borrower to upload statements`. Verify: it and the suite's other tests pass.
- [x] 5.2 In `apps/api/test/workflow-recommendation.e2e-spec.ts`, add the e2e test `A case waiting for documents returns 409 on recommend`. Verify: it and the suite's other tests pass.
- [x] 5.3 Check that `Each transition logs a System activity with stage before and after` (`workflow-case-tracking.e2e-spec.ts`), `History appears newest first` and `An approver sees no recommend form`, `Officer sends a counter-offer from the case screen`, `A missing reason code shows an error and keeps the case in review`, `Case page shows the signed documents labelled simulated` and `Case page without documents says so` (staff) still pass unchanged. Verify: they pass.

## 6. Staff scenarios

- [x] 6.1 In `apps/staff/e2e/applicants.ts`, add `referredApplication(request, customerRef = 'SYN-F2-THIN')` returning the name, application id, case id and headers (`referredApplicant` wraps it), `requestedStatements` and `uploadedStatements` (design decision 16). Verify: lint passes and existing staff tests still pass.
- [x] 6.2 In `apps/staff/e2e/workflow-document-requests.spec.ts`, add the Playwright test `Officer requests bank statements from the case screen`. Verify: it passes twice in a row.
- [x] 6.3 In the same file, add the Playwright test `An approver sees no request button`. Verify: it passes.
- [x] 6.3b In the same file, add the Playwright test `An open request shows the waiting message`. Verify: it passes.
- [x] 6.4 In `apps/staff/e2e/documents-statement-upload.spec.ts`, add the Playwright test `The case screen shows the F2 analysis labelled simulated`. Verify: it passes twice in a row.
- [x] 6.5 In the same file, add the Playwright test `The case screen shows Analysis unavailable after an outage`. Verify: it passes.

## 7. Integration check

- [x] 7.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
