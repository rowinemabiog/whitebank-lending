# Design

## Context

- `IntakeService.submit(tenantId, customerRef, input)` (`intake/intake.service.ts:64`) runs every intake rule: consents, product, ranges, the optional core lookup by CIF, then the insert and `ApplicationSubmitted`. Its `channel` is typed `'mobile' | 'web'`. The DB check (`application.entity.ts:21`) and the event type (`common/events.ts:25`) already allow `branch`.
- Every check in the decision pipeline is keyed by the event's `applicantReference` (`decisioning/decision-pipeline.service.ts:85`), which is the application's customer reference. When a check is unavailable the application is referred, never scored (decision pipeline spec).
- The simulated core answers `getCustomer` from `PERSONAS[cif].core`. Only `SYN-F1-PRIME` has one, and `SYN-OUTAGE` throws `CoreUnavailable` (`core-banking/simulated-core-banking.ts:27`). The simulated bureau, KYC, AML, fraud and income providers read `PERSONAS[subjectRef]`. A persona without a block answers as an unknown reference: bureau no-hit, KYC pass, AML clear, fraud low, income unverified.
- Core mode comes from `resolveMode('CORE_BANKING_MODE')`. Today only `simulated` has a provider (`core-banking.providers.ts:9`).
- Cases are created asynchronously by `CasesService.open` on `ApplicationSubmitted` (`workflow/cases.service.ts:181`), with actor `System` and action `submittedAction(channel)` (`Application submitted from branch` for `branch`). `workflow` imports `intake`, so `intake` cannot call `workflow`.
- Staff actor columns follow `<x>_by_user_id` + `<x>_by_name` with no foreign key (`recommended_by_*`, `requested_by_*`).
- Staff routes: `@Roles(...)` with `@CurrentStaff()`. `@StaffOrChannel(...roles)` opens a route to both. The staff app reads the API through `authed()` (openapi-fetch), and its forms are server actions with `useActionState` (`simulated-borrower-card.tsx`).
- Prototype `SCREENS['new-app']` (`docs/prototype/whitebank-lending-prototype.html:1375`): a crumb, a header, then a two-column split. Left: "1 · Customer", "2 · Loan request", "3 · Documents". Right: "Consent" and "Submit".

## Goals / Non-Goals

**Goals:** staff-assisted intake through the existing `IntakeService.submit`, the synthetic-customer list and its gate, the two new personas, the loan purpose, the assisting staff user as the creation actor, and the `new-app` screen.

**Non-Goals:** walk-in customers (no CIF), drafts, document capture, a quote on the form, duplicate detection, a staff read route for applications.

## Decisions

1. **Applicant reference = CIF** for assisted intake (grill Q1). The staff route calls `intake.submit(staff.tenantId, body.cif, { ...body, channel: 'branch' })`, so the core link, the persona-keyed checks and the case all key off the same reference.
2. **Personas** (`integration-hub/simulated/personas.ts`, grill Q1–Q3):
   - `SYN-F1-PRIME`: label becomes `Prime borrower: auto-approve`. Data unchanged.
   - `SYN-F2-THIN`: label becomes `Thin file: referred`. It gains `core`: `Synthetic Thin-File Borrower`, `1999-03-08`, KYC `verified`, savings `SYN-ACCT-F2-0001` (the seed's F2 disbursement account).
   - New `SYN-BUREAU-OUTAGE`, inserted after `SYN-F2-THIN`: label `Bureau outage: manual review`, `core`: `Synthetic Outage Borrower`, `1985-11-20`, KYC `verified`, savings `SYN-ACCT-BO-0001`, and `bureau: { fail: 'outage' }` only. KYC, AML and fraud pass and income is unverified, so the decision refers with a single `credit-bureau` unavailable trigger. `SYN-ACCT-OUTAGE` is reserved for core loan-account failures, so the account ref avoids it.

   Only `integration-hub-credit-bureau` lists personas in a requirement. Core profiles are not listed in any spec, so `integration-hub-core-banking` (being changed by #67) is untouched.

3. **List and gate** live in `integration-hub` and are exported from its index:
   - `syntheticCoreCustomers()`: every persona with a `core` block, in object order, as `{ cif, fullName, label }`. That is exactly the three above.
   - `simulatedCoreEnabled()`: `process.env.NODE_ENV !== 'production' && resolveMode('CORE_BANKING_MODE') === 'simulated'`, read per request so tests can flip `process.env`.

   Why: the personas exist only in the simulated core, so the core mode is the right switch, not the identity mode (grill Q4). Production is short-circuited first, because `resolveMode` throws when the mode is unset in production.

4. **`AssistedIntakeController`** in `intake`: `@Controller()` with class-level `@Roles('branch', 'officer')` and `@ApiTags('applications')`.
   - `GET synthetic-customers`: `simulatedCoreEnabled()` false → `NotFoundException('Not found')`. Otherwise `SyntheticCustomerDto[]` (`cif`, `fullName`, `label`). The guard also lets `compliance` read it (ADR-0006 R4); the POST stays `branch` and `officer` only.
   - `POST assisted-applications`: body `AssistedApplicationDto = OmitType(SubmitApplicationDto, ['channel', 'cif'])` plus a required `@Matches(CIF) cif`. It returns 201 with `ApplicationDto` and no `Location`, because no staff read route exists.

   Why: a separate route keeps the channel contract untouched (grill Q5). Rejected: dual-mode `POST /v1/applications`.

5. **Pre-fill opens to staff**: `@StaffOrChannel('branch', 'officer')` on `prefill`. If the class-level `@Channel()` still wins in the guard, move `@Channel()` to the method instead; the route's channel behavior must not change. `compliance` also reads it, as on every role-gated GET (ADR-0006 R4, `platform/auth.ts:188`); other staff roles get 403 from the roles guard.
6. **`IntakeService.submit` input** gains `channel: 'mobile' | 'web' | 'branch'`, `purpose?: string` and `assistedBy?: { userId: string; displayName: string }`. They are stored as `purpose`, `assisted_by_user_id` and `assisted_by_name`. `ApplicationRecord` returns `purpose`. The event payload gains `assistedBy?: string` (the display name), an addition-only change that the proposal names (ADR-0005 R5).
7. **Migration `AddAssistedIntake`** on `applications`:
   - `purpose text NULL`, with `CHK_applications_purpose`: `purpose IS NULL OR char_length(purpose) BETWEEN 1 AND 200`
   - `assisted_by_user_id uuid NULL` and `assisted_by_name text NULL`, with `CHK_applications_assisted_by`: `(assisted_by_user_id IS NULL) = (assisted_by_name IS NULL) AND (assisted_by_user_id IS NULL OR channel = 'branch')`

   There is no foreign key, as with `recommended_by_user_id`. Existing rows stay valid.

8. **Purpose DTO** on `SubmitApplicationDto`: `@IsOptional()`, a trim `@Transform`, `@IsString()`, `@Length(1, 200)`. Blank after trimming → 400. `ApplicationDto.purpose: string | null`. Case detail's application DTO gains `purpose` from `IntakeService.get` (grill Q12–Q13).
9. **Creation actor**: `CasesService.open` writes `actor: p.assistedBy ?? 'System'` (grill Q6). The action stays `submittedAction(channel)`.
10. **`new-app` page** (`apps/staff/app/(shell)/new-app/page.tsx` + `loading.tsx`, grill Q9 and Q14). The static route wins over `[route]`.
    - The server component calls `requireRoute('new-app')`, then `GET /v1/synthetic-customers`. On 404 it shows an empty-state card: "No synthetic customers in this environment." For each customer it fetches `GET /v1/customers/{cif}/prefill` (three calls, in parallel), plus `GET /v1/products`. The pre-fill really comes from core, and picking a customer needs no round trip.
    - A client component, `components/assisted-application-form.tsx`, renders the prototype layout without the Documents card, Save draft, Employer, Monthly obligations and the repayment estimate:
      - Crumb "Applications / New assisted application" and the header copy.
      - **1 · Customer**: a select labelled "Existing customer (from core)", with each option `<label> · <fullName> · <cif>`; the first is selected. Read-only full name, birth date and KYC status, a badge with the pre-fill's provider mode ("Simulated"), and a "Disbursement account" select of the deposit accounts.
      - **2 · Loan request**: a product select with range hints, Purpose (`required`, default "Personal"), Amount (₱), Tenor (months), and Declared monthly income (₱) as `required` number inputs.
      - **Consent**: "Captured on the customer's behalf." plus three checkboxes: "Credit bureau check", "Data processing (Data Privacy Act)" and "Terms and conditions". They are not `required`, so the API's 422 is the single rule (grill Q8).
      - **Submit**: "Submitting runs checks and the decision pipeline. Most cases decide in under a minute." and a "Submit application" button, disabled while pending.
    - Server action `submitAssisted` in `app/(shell)/new-app/actions.ts`:
      - It builds the body: amounts as the typed strings, `tenorMonths` as a number, consents for the ticked boxes with `CC-2026.1`, `DP-2026.1` and `TC-2026.1`, and `fullName` and `birthDate` from the pre-fill.
      - On 201 it polls `GET /v1/cases?status=all` every 250 ms, for up to 5 s, until a case with that `applicationId` has left `submitted`, then redirects to `/case/<id>`. If none appears, it redirects to `/apps` (grill Q10).
      - On 400 or 422 it returns the problem's detail, or its errors joined, and shows it in a `role="alert"` above the button. Anything else throws.
11. **Entry point**: `PageHeader` gains an optional `action` slot. All applications passes a "New assisted application" link to `/new-app` when `getMe()` holds `branch` or `officer` (grill Q11).
12. **Case screen**: a "Purpose" row with the application's purpose, shown only when it is set.
13. **Tests**:
    - API e2e in a new `apps/api/test/intake-assisted-application.e2e-spec.ts`. It inserts officer and approver users and sessions the way `documents-simulated-borrower.e2e-spec.ts` does. The pipeline Scenarios wait for the case stage. The production Scenario sets `process.env.NODE_ENV` and restores it in `finally`.
    - The modified capabilities' Scenarios are added to their existing suites.
    - Staff Playwright in a new `apps/staff/e2e/intake-assisted-application.spec.ts`. Case names (`Synthetic Prime Borrower` …) never start with `Synthetic Applicant`, so the seeded-case list assertions are unaffected.

## Rejected

- **A separate applicant reference per list entry** (a working CIF paired with `SYN-OUTAGE`): two references to follow, and `SYN-OUTAGE` fails all five checks rather than the bureau alone.
- **Gating on `simulatedIdentityEnabled()`**: the personas belong to the simulated core, not to sign-in.
- **Making `POST /v1/applications` dual-mode**: the channel route's `X-Customer-Ref` and `channel` field don't fit staff, and the channel contract would change.
- **The API returning the case id**: `intake` → `workflow` is an import cycle (ADR-0001). The staff action finds the case through the cases list instead.
- **Purpose required in the API**: it would break the borrower apps' existing submissions. The staff form requires it instead.
- **Purpose left out** (initial recommendation): the user chose to add it and copy the prototype's field.
- **Client-side consent and range validation**: one rule set in the API, whose message the page shows.

## Risks / Trade-offs

- [The redirect poll waits up to 5 s for the decision] → F1's simulated checks take ~150 ms. On timeout the officer lands on All applications, where the case is listed.
- [The pre-fill is read when the page loads, not when a customer is picked] → the synthetic profiles never change. A real core would want per-pick fetching, together with walk-in support.
- [Resubmitting creates several open cases with the same name] → intended for video retakes (issue acceptance). Duplicate detection is out of scope.

## Migration Plan

One additive migration (nullable columns and checks). Rollback is its `down`, which drops the checks and columns.
