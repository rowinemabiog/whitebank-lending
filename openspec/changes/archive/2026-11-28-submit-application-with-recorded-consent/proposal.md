# Proposal

## Why

F1 step 01 (the borrower applies in the app and gives consent) starts every downstream flow, but nothing receives an application yet. Workflow (#15), pre-fill (#17), decisioning (#18) and the case view (#19) all wait for an `ApplicationSubmitted` event and an application they can read. This change, issue #16, creates the `intake` module. It delivers the submission part of `LND-INT-001`, explicit consent capture (`LND-INT-006`), and the capture, versioning and viewing parts of `LND-CMP-001`.

## What Changes

- **New `intake` module** with two tenant-scoped tables:
  - `applications`: product code and pinned version, amount, tenor, declared monthly income, applicant (customer reference, full name, birth date), disbursement account reference, channel, submitted time;
  - `consent_records`: one row per consent, with type, terms version, channel, recorded time and the borrower's customer reference.
- **`POST /v1/applications`** (channel token, ADR-0007). The body holds:
  - `productCode`, `amount` (decimal string), `tenorMonths`, `declaredMonthlyIncome` (decimal string);
  - `applicant` (`fullName`, `birthDate`);
  - `disbursementAccountRef`;
  - `channel` (`mobile` or `web`);
  - `consents`: one `{ type, termsVersion }` each for `credit_check`, `data_processing` and `terms`.

  The applicant reference is the `X-Customer-Ref` header. The product, amount and tenor are checked against the tenant's latest published product, and that version is pinned. Missing consents and product-rule failures return 422 problem details that name the field. Shape errors, such as an amount sent as a JSON number, return 400. On success, the application and its consents are stored in one transaction, `ApplicationSubmitted` is published after commit, and the response is 201 with the application and a `Location` header.

- **`GET /v1/applications/{id}`** (channel token) returns the application with its consents. It returns 404 unless the application belongs to the caller's tenant and to the borrower in `X-Customer-Ref`.
- **`IntakeService`** is exported from `intake/index.ts` with `submit(...)` and `get(tenantId, id)`, so workflow (#15, #19) and pre-fill (#17) can read applications in-process.

## Capabilities

### New Capabilities

- `intake-application-submission`: channel submission of a loan application with recorded consents; validation against the tenant's published product with version pinning; the `ApplicationSubmitted` event; reading the application back as its borrower; tenant and borrower isolation.

### Modified Capabilities

None. `ApplicationSubmitted` is already defined in `common/events.ts` with the payload this change publishes, so no field is added (ADR-0005 R5).

## Impact

- **Nest modules:** new `intake` module (ADR-0001), registered in `app.module.ts`. It imports only the public surfaces of `platform` (`Channel`, `CurrentChannel`) and `products` (`ProductsService`), plus `common/money` and `common/events`. No other module changes.
- **API contract:** two new channel routes. `openapi.json` is regenerated.
- **Database:** new tables `applications` and `consent_records`, each with `tenant_id` (ADR-0002 R1). Money is `numeric(18,2)` (ADR-0003 R2). One generated migration, schema only.
- **Events:** first real publisher of `ApplicationSubmitted` (ADR-0005 R2: after commit).
- **Personal data:** applicant name, birth date and account reference are stored and carried on the in-process event (ADR-0005 R4). They are never logged. Tests use synthetic values only.
- **Dependencies:** none.

## Out of scope

- Save and resume (`LND-INT-003`), duplicate detection (`LND-INT-007`), staff-assisted intake (`LND-INT-005`, the `branch` channel), file intake (`LND-INT-010`, `email_file`), uploads.
- Pre-filling from core and linking a core customer (`LND-INT-002`, #17).
- Marketing and data-sharing consents, consent revocation, and a consent-text store per tenant (rest of `LND-CMP-001`).
- Application stages and status. Workflow (#15) owns the case stage.
- Idempotent retries (`Idempotency-Key`) and per-route throttling.
