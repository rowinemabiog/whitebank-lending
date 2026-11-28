# Design

## Context

Self-service (#20) publishes `OfferAccepted { applicationId, offerId, acceptedTerms }` after the borrower acknowledges disclosure `TIL-PH-2026.1`. `OffersService.get(tenantId, customerRef, applicationId)` returns the `QuotedOffer` (terms, fee, core product code, disclosure version, figures, `acceptedAt`), but self-service exports nothing yet. `IntakeService.get(tenantId, id)` gives `fullName`, `customerRef`, `productCode` and `productVersion`; `ProductsService.getVersion` gives the product `name`. `CoreBankingClient.quote` returns the figures and a numbered schedule, or throws `CoreUnavailable` (503). `EsignatureClient` (#14) has `createEnvelope({ documents, signer })` and `sign(envelopeId, signer)`, returns a `SignatureCertificate` with each document's name and SHA-256, throws `EnvelopeNotFound` (422) or `ProviderUnavailable` (503). The simulator keeps envelopes in memory, so an API restart forgets them. Workflow moves a case `documentation → booking` on `AgreementSigned { applicationId, agreementId }`. Channel routes use `@Channel()` and `@CurrentChannel()` (ADR-0007). Staff case routes live on `CasesController` with `@Roles('branch','officer','approver')`; compliance may call any GET (ADR-0006). Since #24, `WorkflowModule` exports `CasesService` (`get(tenantId, id)`), and `SelfServiceModule` imports `WorkflowModule`. Requirements: `specs/documents-loan-agreement/spec.md`.

## Goals / Non-Goals

**Goals:**

- F1 step 04 completes: acceptance produces the three documents, the borrower signs, the certificate is stored and `AgreementSigned` moves the case to `booking`.
- A core or e-signature hiccup, or an API restart, never leaves a case unsignable.

**Non-Goals:** PDF, object storage, retention, uploads, OCR, approval letters, bank signatories, template admin, a borrower document read, a staff content viewer (see the proposal's "Out of scope").

## Decisions

Grill answers (#21), each with its reason:

1. **Format and storage:** HTML text in a Postgres `text` column, named `loan-agreement.html`, `disclosure-statement.html`, `promissory-note.html`, each with its SHA-256 (hex, of the UTF-8 content) stored next to it. Why: the issue puts PDF and object storage out of scope, and HTML needs no dependency.
2. **Templates:** TypeScript string constants in `documents/templates.ts`, one per kind, each with a version string (`loan-agreement@1`, `disclosure-statement@1`, `promissory-note@1`) stored on the document. Merge fields are `{{field}}`; `render(template, fields)` HTML-escapes every value and throws on a placeholder with no field, so a typo fails the test instead of shipping an empty blank. Schedule rows are pre-rendered (escaped) and merged as one raw `{{{scheduleRows}}}` field, the only raw one. Lender-neutral wording ("the Lender"): no bank-specific text (ADR-0002 R2). Why: template admin is out of scope, and code templates are versioned by git.
3. **Recovery on sign:** `sign()` generates missing documents when the offer is accepted, and opens a new envelope with the stored documents when the agreement has none or the provider throws `EnvelopeNotFound`. While core or e-signature is unavailable it returns 503 and stores nothing. "Signing before generation" is signing before acceptance → 409. Why: the simulator forgets envelopes on restart, and a lost `OfferAccepted` (ADR-0005 at-most-once) or a core outage would otherwise leave the case stuck.
4. **Signature contract:** `POST /v1/applications/{id}/signature` takes an empty body; the signer is the channel principal's customer reference. First signing → 201 with the certificate; repeat → 200 with the same one, nothing published; offer not accepted → 409 (`ConflictException`); unknown application, another tenant or another borrower → 404 (`ParseUUIDPipe({ errorHttpStatusCode: 404 })` too). Why: mirrors offer acceptance, so apps can retry safely.
5. **Staff access:** `GET /v1/cases/{id}/documents` has the case view's roles (`@Roles('branch','officer','approver')`, compliance through ADR-0006; `ops` gets 403). It lives in the documents module's `CaseDocumentsController` (`@Controller('cases')`), which maps the case to its application with workflow's exported `CasesService.get(tenantId, id)` (404 when absent) and calls `DocumentsService.listForApplication`. Why: the roles were the grill answer; the placement changed after #24 made self-service import workflow, because `WorkflowModule` importing `DocumentsModule` (which imports `SelfServiceModule`) would be a module cycle. `ops` gets documents with the `signing` screen.
6. **Hash re-verify:** every staff read recomputes SHA-256 of each stored content; `verified` is true only when it equals the stored `sha256` and, once signed, the certificate's hash for that name.
7. **Simulated label:** each document stores the provider mode of the core quote it was built from; the content opens with a banner `SIMULATED: not a legal document` when that mode is not `live`. The certificate carries the e-signature provider's mode. Why: LND-IH-008, and a saved copy can never pass as real.
8. **Demo seed:** `DemoSeedModule` also imports `IntegrationHubModule`, `SelfServiceModule` and `DocumentsModule`, so a fresh seed gives `Synthetic Applicant Three` a pending offer. A new persona `Synthetic Applicant Eleven` (`SYN-F1-PRIME`, CIF `SYN-F1-PRIME`, 150000.00 / 24 months, income 78000.00, mobile) is submitted, waits for `offer`, is accepted with `OffersService.accept(... { acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'mobile' })`, then signed with `DocumentsService.sign` once its agreement exists, and the seed waits for `booking`. Each step runs only when its result is missing (existing application, existing acceptance, existing certificate), so a rerun does nothing. Signing in the seed process is fine: the certificate lands in Postgres.
9. **Documents card:** rows of name, status pill (`Generated`, `Sent for signature`; after signing `Signed`, and `Acknowledged` for the disclosure statement), provider mode badge, first 12 hex of the hash with a verified mark or a red `Hash mismatch` pill; a line with signing time and envelope id once signed; `No documents yet.` when empty. No content viewer, no "All versions". Why: the prototype's Documents card, without the out-of-scope repository.
10. **Activity history unchanged:** the existing `Offer accepted` and `Agreement signed` entries cover the flow.
11. **ADR-0003 R1 amendment:** a generated loan document keeps the schedule as rendered text, a signed record of what was disclosed that lending never reads figures back from, so it is not a system of record. Status line: "Amended 2026-11-28 (#21)".

Added after code review:

- **A signature stands for a lost acceptance:** when `OfferAccepted` was lost, workflow never moved the case to `documentation`, so recovery on sign would leave it in `offer` with a signed agreement. Workflow now moves `offer` or `documentation` to `booking` on `AgreementSigned` (a `workflow-case-tracking` delta).
- **409 for the borrower's own application without an accepted offer:** `sign()` checks the application belongs to the caller (else 404) before asking for the offer, so an application still in review or declined gets 409, not 404.

Choices made without the grill:

12. **Data sources:** `IntakeService.get` (name, customer reference, product code and version), `ProductsService.getVersion` (product name), `OffersService.get` (accepted terms, fee, core product code, disclosure version), and a fresh `CoreBankingClient.quote(coreProductCode, amount, tenor, rate)` for every figure and the schedule. Total cost of credit = quote's total interest + offer fee (`Decimal`). `SelfServiceModule` adds `exports: [OffersService]`; `self-service/index.ts` re-exports `OffersService` and `type QuotedOffer`. Rejected: adding fields to `OfferAccepted` (ADR-0005 R5 allows it, but the offer read already has everything and `sign()` needs it anyway).
13. **Immutability in the database:** a `BEFORE UPDATE OR DELETE` row trigger on `loan_documents` raises an exception. `TRUNCATE` and dropping the test database still work. Why: the database, not app discipline, guarantees it.
14. **Merge formatting:** money as `Decimal.toFixed(2)` with comma thousands (`150,000.00`), rates as `14.40%` (at least 2 decimals), dates as ISO `YYYY-MM-DD` (UTC).

### Generation (`generate(tenantId, applicationId)`)

Called by the `OfferAccepted` subscriber `documents.agreements` (tracked and awaited in `beforeApplicationShutdown`, as self-service does) and by `sign()`.

1. `intake.get` → none: return. `offers.get(tenantId, application.customerRef, applicationId)` → none or not accepted: return. `products.getVersion` for the name (fall back to the code).
2. `core.quote(...)`. `CoreUnavailable` propagates: the subscriber's failure is logged by the bus; `sign()` returns 503.
3. Render the three documents and hash them.
4. One transaction: `INSERT INTO agreements … ON CONFLICT (tenant_id, application_id) DO NOTHING RETURNING id`; no row → another run won, return. Insert the three `loan_documents`.
5. After commit, `openEnvelope(agreement)`: `esign.createEnvelope` with the three documents (UTF-8 buffers), signer `customerRef`; store `envelope_id` with `UPDATE … WHERE signed_at IS NULL`. In the subscriber, a `ProviderUnavailable` here is logged and swallowed: the documents stay `generated` and `sign()` opens the envelope later.

### Signing (`sign(tenantId, customerRef, applicationId)`)

1. Load the agreement by tenant, application and customer reference. None → `offers.get(...)`: none → 404; not accepted → 409; accepted → `generate()` and reload.
2. Certificate stored → return it, `created: false`.
3. No envelope → `openEnvelope`. `esign.sign(envelopeId, { signerRef })`; on `EnvelopeNotFound` → `openEnvelope` once more and sign again.
4. `UPDATE agreements SET signed_at, certificate WHERE id AND tenant_id AND signed_at IS NULL RETURNING`. Row → publish `AgreementSigned { applicationId, agreementId }` after the update, `created: true`. No row → a concurrent sign won: return the stored certificate, `created: false`.

Document status is derived, not stored: `signed` when the agreement has a certificate, `sent` when it has an envelope, otherwise `generated`.

### Tables

`agreements`:

| column           | type                      | notes                                  |
| ---------------- | ------------------------- | -------------------------------------- |
| `id`             | uuid pk                   | the `agreementId` in `AgreementSigned` |
| `tenant_id`      | uuid                      | ADR-0002                               |
| `application_id` | uuid                      | `UNIQUE (tenant_id, application_id)`   |
| `customer_ref`   | text                      | the signer                             |
| `envelope_id`    | text null                 |                                        |
| `signed_at`      | timestamptz null          | the certificate's signing time         |
| `certificate`    | jsonb null                | the `SignatureCertificate` as returned |
| `created_at`     | timestamptz default now() |                                        |

Check: `signed_at` and `certificate` both null or both set, and a certificate needs an envelope.

`loan_documents`:

| column             | type                      | notes                                                         |
| ------------------ | ------------------------- | ------------------------------------------------------------- |
| `id`               | uuid pk                   |                                                               |
| `tenant_id`        | uuid                      |                                                               |
| `agreement_id`     | uuid                      | FK `agreements(id)` within the module                         |
| `kind`             | text                      | `loan_agreement` / `disclosure_statement` / `promissory_note` |
| `name`             | text                      | file name                                                     |
| `template_version` | text                      |                                                               |
| `content`          | text                      |                                                               |
| `sha256`           | char(64)                  | check `^[0-9a-f]{64}$`                                        |
| `provider_mode`    | text                      | check `simulated`/`sandbox`/`live`                            |
| `generated_at`     | timestamptz default now() |                                                               |

`UNIQUE (tenant_id, agreement_id, kind)`; trigger `loan_documents_immutable` refuses UPDATE and DELETE. No foreign key to other modules' tables (ADR-0001).

### Responses

- `SignatureCertificateDto`: `envelopeId`, `signerRef`, `signedAt`, `providerMode`, `documents: [{ name, sha256 }]`. Returned by the channel route and nested in the staff response.
- `CaseDocumentsDto`: `documents: CaseDocumentDto[]` (ordered agreement, disclosure, note), `certificate: SignatureCertificateDto | null`.
- `CaseDocumentDto`: `id`, `kind`, `name`, `templateVersion`, `status`, `providerMode`, `sha256`, `verified`, `generatedAt`, `content`.

## Rejected

- **PDF and object storage now:** a new dependency and infrastructure the issue puts out of scope.
- **A template table:** template admin is out of scope; code templates are versioned in git.
- **No recovery on sign:** an API restart (simulator) or a lost event would leave the F1 demo unsignable.
- **Persisting envelopes in the simulator:** changes `integration-hub-esignature`, outside #21, and a real provider keeps its envelopes anyway.
- **The documents route on workflow's `CasesController`:** the grill's first placement, now a module cycle (workflow → documents → self-service → workflow) since #24.
- **Disclosure without a schedule:** leaves `LND-CMP-002` partial; ADR-0003 is amended instead.
- **Stored document status:** derived from the agreement, so it can never disagree with the certificate, and the immutable rows never need updating.
- **Content in the Documents card:** no viewer was asked for; the API returns content for later screens and for the tests.

## Risks / Trade-offs

- [Two signs racing on a not-yet-generated agreement each call `generate()`] → `ON CONFLICT DO NOTHING` keeps one agreement; both then sign the same envelope, and the conditional certificate update publishes once.
- [Two envelopes opened concurrently for one agreement] → the last `envelope_id` wins; both cover the same hashes, and the conditional certificate update publishes once.
- [The fresh quote could differ from the figures the borrower accepted if core changed in between] → core is deterministic for the same inputs; a mismatch check is a follow-up if a live core shows drift.
- [Staff list response carries the documents' content, including the synthetic borrower name] → the same roles already read the name on the case view.
- [Adding Synthetic Applicant Eleven changes the All applications list] → the `workflow-case-tracking` delta moves the seed to six cases (open list includes `booking`), and its e2e tests are updated in the same change. ("Synthetic Applicant Five" is already the seeded disbursed case, hence Eleven.)

## Migration Plan

One additive migration (`CreateLoanDocuments`): the two tables, their constraints and the trigger (the trigger SQL is added by hand to the generated migration, with its `down`). Rollback drops the trigger, function and tables. The seed change applies on the next `db:seed`.
