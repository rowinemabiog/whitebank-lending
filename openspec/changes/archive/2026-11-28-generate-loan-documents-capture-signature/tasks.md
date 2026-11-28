# Tasks

## 1. Schema and contracts

- [x] 1.1 Create `apps/api/src/documents/agreement.entity.ts` with `Agreement` and `LoanDocument`, following design.md "Tables": `tenant_id` on both, `UNIQUE (tenant_id, application_id)` on agreements, `UNIQUE (tenant_id, agreement_id, kind)` on documents, the FK from documents to agreements, and `@Check`s for kind, provider mode, the `sha256` hex pattern, and "certificate and signed time both null or both set, and a certificate needs an envelope". Verify: typecheck passes.
- [x] 1.2 Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateLoanDocuments`. Check that it creates only the two tables with their constraints, then add by hand the `loan_documents_immutable` function and `BEFORE UPDATE OR DELETE` row trigger (design decision 13) and drop both in `down`. Verify: `migration:run` applies it on `whitebank_lending_21`, and `migration:revert` followed by `migration:run` succeeds.
- [x] 1.3 Create the DTOs per design.md "Responses": `SignatureCertificateDto` in `apps/api/src/documents/signature.controller.ts`, and `CaseDocumentsDto` and `CaseDocumentDto` in `apps/api/src/documents/case-documents.controller.ts`, each with explicit `@nestjs/swagger` decorators (ADR-0004 R3). Verify: typecheck passes.

## 2. Implementation

- [x] 2.1 In `self-service`, add `exports: [OffersService]` to `SelfServiceModule`, and re-export `OffersService` and `type QuotedOffer` from `index.ts` (design decision 12). Verify: lint passes.
- [x] 2.2 Create `apps/api/src/documents/templates.ts`: the three versioned templates and `render()` per design decisions 2, 7 and 14, with a `templates.spec.ts` unit test that checks escaping, the raw schedule field, money and rate formatting, and that an unknown placeholder throws. Verify: `pnpm --filter @whitebank-lending/api test` passes.
- [x] 2.3 Create `apps/api/src/documents/documents.service.ts`:
  - the `OfferAccepted` subscriber `documents.agreements`, with in-flight runs awaited in `beforeApplicationShutdown`;
  - `generate()` per design.md "Generation";
  - `sign()` per design.md "Signing" and design decisions 3 and 4, publishing `AgreementSigned` only when the conditional certificate update returned a row;
  - `listForApplication()` with the derived status and the re-verified hash (design decision 6).

  Verify: lint and typecheck pass.

- [x] 2.4 Create `apps/api/src/documents/signature.controller.ts` (`@Channel()`, `@Controller('applications')`) with `POST :id/signature`: 201 for a first signing, 200 for a repeat, and 404, 409 and 503 documented. Use `ParseUUIDPipe({ errorHttpStatusCode: 404 })`. Verify: lint and typecheck pass.
- [x] 2.5 Create `documents.module.ts` and `index.ts` (exporting `DocumentsModule` and `DocumentsService`), importing `IntakeModule`, `ProductsModule`, `SelfServiceModule`, `WorkflowModule` and `IntegrationHubModule`, and register it in `app.module.ts`. Verify: lint, including module boundaries, passes.
- [x] 2.6 Create `apps/api/src/documents/case-documents.controller.ts` (`@Roles('branch','officer','approver')`, `@Controller('cases')`) with `GET :id/documents` (design decision 5): `CasesService.get` → 404 for an unknown or other tenant's case (`ParseUUIDPipe`, 400 for a non-UUID as the case detail), 200 with `CaseDocumentsDto` otherwise. Verify: lint and typecheck pass.
- [x] 2.7 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the two routes and their schemas.
- [x] 2.8 Update `apps/api/src/db/seed.ts` per design decision 8: import `IntegrationHubModule`, `SelfServiceModule` and `DocumentsModule` into `DemoSeedModule`, add `Synthetic Applicant Eleven`, accept and sign it only when not already done, and wait for `booking`. Update any staff e2e test that the extra seeded case breaks (API tests: task 3.18). Verify: `db:seed` runs twice on `whitebank_lending_21` without error, and Eleven is in `booking`.
- [x] 2.9 Add the Documents card to `apps/staff/app/(shell)/case/[id]/page.tsx` per design decision 9, fetching `GET /v1/cases/{id}/documents` alongside the case detail, after `pnpm --filter @whitebank-lending/staff gen:api`. Verify: staff lint, typecheck and build pass.

## 3. API scenarios (`apps/api/test/documents-loan-agreement.e2e-spec.ts`)

Boot `AppModule` with `configureApp`. Tests needing a fresh application create random tenants with `PL` version 1 (core `SIM-PL`, fee 1500.00, rates A 14.40 …, `live`) and `PL` rule set version 1 through the entities, get a channel token as `self-service-offer-acceptance.e2e-spec.ts` does, submit through `POST /v1/applications`, poll the offer, accept it, and poll `GET /v1/cases/{id}/documents` as an `officer` of that tenant until the documents appear. They collect `AgreementSigned` with their own subscriber; "no event" checks wait a short settle time. Seed-based tests run `seedDemoData` and sign in as the seeded users.

- [x] 3.1 Add the e2e test `Acceptance produces three documents with the synthetic terms merged in`. Verify: it passes.
- [x] 3.2 Add the e2e test `A second acceptance event does not generate again`, publishing `OfferAccepted` again with `app.get(EventBus)`. Verify: it passes.
- [x] 3.3 Add the e2e test `Simulated documents carry the simulated label`. Verify: it passes.
- [x] 3.4 Add the e2e test `Disclosure statement shows core's figures and a 24-line schedule`. Verify: it passes.
- [x] 3.5 Add the e2e test `Hashes re-verify against the content and the certificate`. Verify: it passes.
- [x] 3.6 Add the e2e test `A stored document cannot be changed or deleted`, trying a raw SQL `UPDATE` and `DELETE` on `loan_documents`. Verify: it passes.
- [x] 3.7 Add the e2e test `Signing stores a certificate covering all three hashes and publishes AgreementSigned`. Verify: it passes.
- [x] 3.8 Add the e2e test `Signing twice returns the same certificate`. Verify: it passes.
- [x] 3.9 Add the e2e test `Signing before generation returns 409`. Verify: it passes.
- [x] 3.10 Add the e2e test `Signing after a lost envelope still succeeds`, setting the agreement's `envelope_id` to an unknown id with raw SQL. Verify: it passes.
- [x] 3.11 Add the e2e test `Signing generates documents that are missing`: publish `DecisionMade` for an application whose offer is then accepted with a raw SQL update (no `OfferAccepted`), so no documents exist. Verify: it passes.
- [x] 3.12 Add the e2e test `E-signature outage returns 503 and signs nothing`: submit as `SYN-OUTAGE`, wait for its decision, publish `DecisionMade` `approved` with terms 150000.00/24/14.40 through `EventBus`, accept, wait for the `generated` documents. Verify: it passes.
- [x] 3.13 Add the e2e test `Another tenant or borrower cannot sign`. Verify: it passes.
- [x] 3.14 Add the e2e test `A case without documents returns an empty list`. Verify: it passes.
- [x] 3.15 Add the e2e test `A role without access gets 403 on case documents`. Verify: it passes.
- [x] 3.16 Add the e2e test `Another tenant's case documents return 404`. Verify: it passes.
- [x] 3.17 Add the e2e test `Demo seed signs the F1 documents of Synthetic Applicant Eleven once`. Verify: it passes.

- [x] 3.18 Update `apps/api/test/workflow-case-tracking.e2e-spec.ts` for the `workflow-case-tracking` delta: `Open list excludes closed cases` (also `booking`), `All list returns every case` (six seeded cases) and `Demo seed runs again without duplicate cases` (six), with Eleven in `SEEDED`. Verify: the suite passes.

- [x] 3.19 Let workflow move a case from `offer` or `documentation` to `booking` on `AgreementSigned` (`apps/api/src/workflow/cases.service.ts`), and add the e2e test `A signature on a case still in offer moves it to booking` to `apps/api/test/workflow-case-tracking.e2e-spec.ts`; assert `booking` in `Signing generates documents that are missing`. Verify: both suites pass.

## 4. Staff scenarios (`apps/staff/e2e/documents-loan-agreement.spec.ts`)

- [x] 4.1 Add the Playwright test `Case page shows the signed documents labelled simulated`. Verify: it passes against the seeded API.
- [x] 4.2 Add the Playwright test `Case page without documents says so`. Verify: it passes.
- [x] 4.3 Update `apps/staff/e2e/workflow-case-tracking.spec.ts` for the `workflow-case-tracking` delta: `All applications shows in-progress cases` (Eleven in Booking), `Closed tab shows declined and disbursed cases` (Eleven absent) and `All tab shows every case` (six). Verify: it passes against the seeded API.

## 5. Docs and integration check

- [x] 5.1 Amend `docs/adr/0003-core-boundary-and-money.md` R1 and its status line per design decision 11. Verify: `pnpm format:check` passes.
- [x] 5.2 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Check that the self-service, workflow and seed-based suites still pass with documents subscribed. Verify: both commands exit 0.
