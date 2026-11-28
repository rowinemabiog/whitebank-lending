# Design

## Context

No `intake` module exists. Its inputs are all in place:

- **Channel auth (#10, ADR-0007).** `@Channel()` and `@CurrentChannel()` give `{ tenantId, clientId, customerRef }`; `X-Customer-Ref` is already validated by the guard.
- **Products (#11).** `ProductsService.getPublished(tenantId, code)` returns the latest version as `ProductTerms` with Decimal ranges.
- **Events (#6, ADR-0005).** `ApplicationSubmitted` is already declared in `common/events.ts` with the exact payload this change publishes.
- **Money.** `common/money` has `IsMoney` (rejects JSON numbers), `formatMoney` and `numericTransformer`.

The seeded `PL` v1 (₱20,000–₱500,000, 6–36 months) covers F1's ₱150,000. Requirements are in `specs/intake-application-submission/spec.md`.

## Goals / Non-Goals

**Goals:**

- One channel route that turns a borrower's application and consents into a stored, product-pinned application and an `ApplicationSubmitted` event.
- `IntakeService.get(tenantId, id)` for workflow (#15, #19) and pre-fill (#17).

**Non-Goals:** everything listed under "Out of scope" in proposal.md: save and resume, duplicates, staff intake, revocation, stages, idempotency.

## Decisions

### Grill decisions (#16)

1. **Channel comes from the body.** A required `channel` field accepts `mobile` or `web`. One app backend holds the channel token for both apps, so the token cannot say which app sent the request. `branch` and `email_file` arrive with staff and file intake.
2. **The app sends the terms version.** Each consent is `{ type, termsVersion }`, with `termsVersion` 1–32 characters from `[A-Za-z0-9._-]`, stored as sent. The app knows which text it showed, and no per-tenant consent-text store exists yet.
3. **Consent time is server time.** `recorded_at` is the database time of the submission's transaction. The client's clock is not trusted, so no client-supplied `givenAt` is stored.
4. **The applicant reference is `X-Customer-Ref`.** There is no body field for it, so the header and the body can never disagree (ADR-0007 R5). It is stored as `customer_ref` on the application and on each consent. The channel GET matches tenant and `customer_ref`; anything else gets 404. `IntakeService.get` matches tenant only, for staff-facing callers.
5. **Three consent types, all required.** `credit_check`, `data_processing` and `terms`. Any missing type gets 422 naming each one. An unknown type, a duplicate type or a missing `termsVersion` is a shape error (400). Marketing and data sharing come later, by widening the CHECK.
6. **Applicant fields.** `fullName` (1–200 characters after trimming) goes on the event as `displayName`. `birthDate` must be strict `YYYY-MM-DD`, a real calendar date before today (UTC). Otherwise the response is 400. Intake applies no age rule, because decisioning's 21–65 knockout (#18) owns it.
7. **Disbursement account reference.** An opaque string of 1–34 characters from `[A-Za-z0-9-]`, not checked against core. Booking checks it.
8. **Status codes.** The DTO checks shape and returns 400 (`IsMoney` makes a JSON number fail). `IntakeService` applies the rules and returns 422 with `detail` naming the field:
   - unknown product code;
   - amount outside `[minAmount, maxAmount]`;
   - tenor outside `[minTenorMonths, maxTenorMonths]`;
   - declared income not above 0;
   - missing consents.

   Being above the auto-approval limit is not an intake error: #18 refers those cases.

9. **Deliberately absent.**
   - No `status` column: workflow owns the stage (#15).
   - No `Idempotency-Key`: `LND-INT-007` handles duplicates later.
   - No per-route throttle: the global one applies.
   - POST returns 201 with the GET body and a `Location` header.

### Files

| File (under `apps/api/src/intake/`) | Holds                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| `application.entity.ts`             | `Application` and `ConsentRecord` entities with `@Check` constraints                        |
| `intake.service.ts`                 | `IntakeService` (`submit`, `get`), `CONSENT_TYPES`, the `ApplicationRecord` and input types |
| `intake.controller.ts`              | `ApplicationsController`, `SubmitApplicationDto` (with nested DTOs) and `ApplicationDto`    |
| `intake.module.ts`                  | `IntakeModule` (imports `ProductsModule`, exports `IntakeService`)                          |
| `index.ts`                          | Public surface: `IntakeModule`, `IntakeService`, `CONSENT_TYPES`, `type ApplicationRecord`  |

Migration: `<ts>-CreateApplications.ts`, generated, schema only. Tests: `apps/api/test/intake-application-submission.e2e-spec.ts`.

### Tables

`applications`:

- `id` (uuid, primary key, `gen_random_uuid()`), `tenant_id` (uuid, not null), with a unique constraint on (`id`, `tenant_id`) for the consent foreign key;
- `customer_ref` (text);
- `product_code` (text) and `product_version` (int). There is no foreign key to `loan_products`: ADR-0001 R2 keeps module tables separable;
- `amount` and `declared_monthly_income` (`numeric(18,2)`, `numericTransformer`);
- `tenor_months` (int);
- `full_name` (text), `birth_date` (date, read as a `YYYY-MM-DD` string), `disbursement_account_ref` (text);
- `channel` (text, CHECK `IN ('mobile','web','branch','email_file')`, the event's union, so staff and file intake need no CHECK change);
- `submitted_at` (timestamptz, default now).

CHECKs: `amount > 0`, `declared_monthly_income > 0`, `tenor_months >= 1`.

`consent_records`:

- `id` (uuid, primary key), `tenant_id` (uuid, not null);
- `application_id`, where (`application_id`, `tenant_id`) is a foreign key to `applications(id, tenant_id)`, `ON DELETE CASCADE`;
- `customer_ref` (text), `type` (text, CHECK `IN ('credit_check','data_processing','terms')`), `terms_version` (text), `channel` (text, same CHECK as above);
- `recorded_at` (timestamptz, default now);
- unique (`application_id`, `type`).

### Service

```ts
const CONSENT_TYPES = ['credit_check', 'data_processing', 'terms'] as const;
type ConsentType = (typeof CONSENT_TYPES)[number];
type ApplicationChannel = 'mobile' | 'web';

interface SubmitApplicationInput {
  productCode: string;
  amount: Decimal;
  tenorMonths: number;
  declaredMonthlyIncome: Decimal;
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  disbursementAccountRef: string;
  channel: ApplicationChannel;
  consents: { type: ConsentType; termsVersion: string }[];
}

interface ApplicationRecord {
  id: string;
  tenantId: string;
  customerRef: string;
  productCode: string;
  productVersion: number;
  amount: Decimal;
  tenorMonths: number;
  declaredMonthlyIncome: Decimal;
  fullName: string;
  birthDate: string;
  disbursementAccountRef: string;
  channel: 'mobile' | 'web' | 'branch' | 'email_file';
  submittedAt: Date;
  consents: { type: ConsentType; termsVersion: string; channel: string; recordedAt: Date }[]; // ordered by type
}

submit(tenantId: string, customerRef: string, input: SubmitApplicationInput): Promise<ApplicationRecord>
get(tenantId: string, id: string): Promise<ApplicationRecord | null>
```

`submit` does the following:

1. Check the consents: all missing types go into one 422.
2. Load `getPublished(tenantId, productCode)`: null gets 422 on `productCode`.
3. Check income, amount and tenor, each with a 422 whose detail names the field and the allowed range.
4. In one `DataSource.transaction`, insert the application and three consent records.
5. After commit, call `EventBus.publish('ApplicationSubmitted', tenantId, payload)` with `applicantReference = customerRef` and `displayName = fullName`.
6. Return `get(...)`.

Errors are `UnprocessableEntityException(<detail>)`, so `ProblemDetailsFilter` puts the message in `detail` (ADR-0004 R2). Detail text names the field and the range, never the applicant's personal data.

### HTTP

`ApplicationsController` sits at `applications`, under `@ApiTags('applications')` and `@Channel()`:

- **`POST /`**:
  - body `SubmitApplicationDto`: `productCode` (1–32 characters from `[A-Z0-9_-]`), `amount` (`IsMoney`), `tenorMonths` (`IsInt`, `Min(1)`), `declaredMonthlyIncome` (`IsMoney`), `applicant` (nested `fullName` and `birthDate`), `disbursementAccountRef`, `channel` (`IsIn(['mobile','web'])`), `consents` (`ValidateNested`, `ArrayUnique` by type, each `type` `IsIn(CONSENT_TYPES)` and `termsVersion`);
  - the `birthDate` past-date check is a `ValidateBy` validator in the controller file;
  - returns 201 `ApplicationDto`, with `Location` set through `@Res({ passthrough: true })`;
  - documents 201, 400 and 422.
- **`GET /:id`**: `ParseUUIDPipe({ errorHttpStatusCode: 404 })`. Returns 404 when `get` returns null or its `customerRef` differs from the caller's. Otherwise 200 `ApplicationDto`.

`ApplicationDto`:

- `id`, `productCode`, `productVersion`;
- `amount` and `declaredMonthlyIncome` (strings, `formatMoney`), `tenorMonths`;
- `applicant` with `reference`, `fullName` and `birthDate`;
- `disbursementAccountRef`, `channel`, `submittedAt` (ISO);
- `consents`, each with `type`, `termsVersion`, `channel` and `recordedAt`.

Every property has `@ApiProperty` (ADR-0004 R3).

### Tests

`intake-application-submission.e2e-spec.ts` boots `AppModule` with `IDENTITY_MODE=simulated` and the provider modes set as in the other e2e specs. In `beforeEach` it creates:

- a fresh tenant with `PL` v1 (the seeded figures);
- a second fresh tenant for the isolation scenarios;
- a channel client per tenant, inserted with a hashed synthetic secret, with tokens obtained from `POST /v1/oauth/token`.

Event scenarios subscribe through `app.get(EventBus).on(...)` and wait a tick. `afterEach` deletes by tenant: applications (consents cascade), products, channel clients and tenants. Every name and reference is synthetic (`Synthetic Applicant One`, `SYN-CUST-001`, `SYN-ACCT-0001`).

## Rejected

- **Channel from the token or a header**: one client serves both apps, and a header splits the request across two places.
- **Server-side terms-version store**: there is no consent-text management yet, so it would be a table with nothing to fill it.
- **Client-supplied consent time**: the client clock is untrusted, and it adds a field with no reader.
- **Applicant reference in the body**: it could disagree with `X-Customer-Ref`.
- **Tenant-only scoping on the channel GET**: it would let one borrower read another borrower's application in the same tenant.
- **Marketing and data-sharing consents now**: outside the issue's scope, and nothing reads them yet.
- **First and last name**: the event already carries a single `displayName`.
- **Checking the disbursement account in core**: the core customer lookup arrives in #17; booking owns the check.
- **Foreign key to `loan_products`**: it would couple intake's tables to the products module (ADR-0001 R2).
- **`status` column, `Idempotency-Key`, per-route throttle**: see decision 9.

## Risks / Trade-offs

- [The app can claim any customer reference] → This is the accepted risk in ADR-0007 R5. Tenant isolation still holds.
- [A crash after commit but before publish leaves an application with no case] → ADR-0005 accepts this. Outbox or sweeper is the upgrade path.
- [Client retries create duplicate applications] → Duplicate detection (`LND-INT-007`) is the follow-up.
- [Terms version is unverified text] → It is stored exactly as sent. A consent-text store can validate it later.

## Migration Plan

One new migration creates both tables, and rollback drops them. No data migration is needed, and no demo seed rows are added.
