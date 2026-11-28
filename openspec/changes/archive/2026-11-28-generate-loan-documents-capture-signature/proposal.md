# Proposal

## Why

F1 step 04 ends with the borrower e-signing the loan documents, but nothing produces them yet. Self-service (#20) publishes `OfferAccepted`, the integration hub (#14) offers a simulated e-signature envelope and certificate, and workflow already moves a case from `documentation` to `booking` on `AgreementSigned`, yet no module renders the documents, stores them or publishes `AgreementSigned`. This change, issue #21, creates the `documents` module. It delivers `LND-DOC-004` (template generation of the loan agreement, disclosure statement and promissory note), the borrower part of `LND-DOC-005` (e-signature with a stored audit certificate), the versioned immutable storage of `LND-DOC-006`, and completes `LND-CMP-002` (a disclosure statement with the schedule, acknowledged before signing).

## What Changes

- **New `documents` module** (ADR-0001). On `OfferAccepted` it renders three documents as HTML from versioned code templates with merge fields: the loan agreement, the disclosure statement (its schedule from a fresh core quote) and the promissory note. It stores each immutably in Postgres with its SHA-256 and opens one e-signature envelope for the borrower with all three.
- **`POST /v1/applications/{id}/signature`** (`@Channel()`): the borrower signs. The certificate is stored, the response is 201 with it, and `AgreementSigned` is published once. A repeat returns 200 with the same certificate. Signing before the offer is accepted returns 409. Signing recovers by itself: it generates documents that are missing although the offer is accepted, and opens a new envelope when there is none or the provider no longer knows it. Core or e-signature unavailable returns 503 and signs nothing.
- **`GET /v1/cases/{id}/documents`** (staff, case view roles): the case's documents, each with its provider mode, status, SHA-256, a `verified` flag recomputed from the stored content on every read, and the certificate once signed.
- **Staff `case` page:** a Documents card, per the prototype.
- **Demo seed:** loads self-service and documents, so `Synthetic Applicant Three` gets a real pending offer, and adds `Synthetic Applicant Eleven`, carried through acceptance and signing to `booking`.
- **ADR-0003 R1 amendment:** a generated loan document keeps the schedule as rendered text, a signed record of what was disclosed, never read back as a system of record.
- **`self-service` exports `OffersService`** so documents can read the accepted offer.

## Capabilities

### New Capabilities

- `documents-loan-agreement`: the three loan documents generated on acceptance, their immutable storage and hash verification, the borrower's signature with its stored certificate and `AgreementSigned`, the staff documents list and Documents card, and the signed demo case.

### Modified Capabilities

- `workflow-case-tracking`: the demo seed now gives six cases, adding `Synthetic Applicant Eleven` in `booking`, so "Demo cases outside production", the "Staff list cases of their tenant" Scenarios (open list includes `booking`, all list has six) and the "All applications screen" Scenarios (In progress shows Eleven in Booking, Closed excludes it, All shows six) change.

`self-service-offer-acceptance` and `workflow-case-view` keep their requirements; the seed's existing personas still end in `offer` and `declined`.

## Impact

- **Nest modules:**
  - new `documents` (`apps/api/src/documents/`), imported by `app.module.ts`. It uses, each through its `index.ts`: `intake` (`IntakeService.get`, for the borrower's name and customer reference), `products` (`ProductsService.getVersion`, for the product name), `self-service` (`OffersService.get`, for the accepted offer, fee and disclosure version), `integration-hub` (`CoreBankingClient.quote`, `EsignatureClient`, `EnvelopeNotFound`) and `platform` (`@Channel()`, `@CurrentChannel()`);
  - `self-service`: `SelfServiceModule` exports `OffersService`, and `index.ts` re-exports it with its `QuotedOffer` type;
  - `workflow`: no code change; documents uses its exported `CasesService.get` to map a case to its application for `GET /v1/cases/{id}/documents`.
- **Shared code:** none. `AgreementSigned { applicationId, agreementId }` already exists in `common/events.ts` and keeps its payload.
- **Database:** new tables `agreements` and `loan_documents` with `tenant_id`, plus a trigger that refuses UPDATE and DELETE on `loan_documents`, in one migration.
- **API contract:** two new routes in `openapi.json`.
- **Staff app:** Documents card on `app/(shell)/case/[id]/page.tsx`.
- **Seed:** `apps/api/src/db/seed.ts`.
- **Docs:** `docs/adr/0003-core-boundary-and-money.md` (R1 amendment).
- **Dependencies:** none. `node:crypto` hashes; the templates are TypeScript strings.

## Out of scope

- PDF output, object storage and retention rules (`LND-DOC-006` retention, `LND-CMP-004`).
- Uploads, OCR and checklists (`LND-DOC-001` to `LND-DOC-003`), approval letters, bank signatories, template admin, document versions beyond the first.
- A borrower read of the documents: the e-signature provider's signing ceremony shows them.
- A staff content viewer, the "All versions" repository and the `signing` screen; `ops` reads documents once that screen exists.
- New case activity entries: `Offer accepted` and `Agreement signed` already cover the flow.
