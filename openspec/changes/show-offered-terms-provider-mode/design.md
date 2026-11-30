# Design

## Context

- **Where the offered terms live.** They are on the self-service `offers` row, created on an approved `DecisionMade` with terms, or on `CaseApproved` (`apps/api/src/self-service/offers.service.ts`). `SelfServiceModule` imports `WorkflowModule`, so workflow cannot read offers through `OffersService` without an import cycle (ADR-0001 R2).
- **What a case holds.** `Case` has the requested `amount` and `tenor_months` from `ApplicationSubmitted`. `CaseDto.amount` is documented as the requested amount. `CasesService.decide()` already computes the approved terms (`LoanTerms`) before publishing `CaseApproved`. `move()` handles `DecisionMade`.
- **How an unavailable check is stored.** The decision pipeline (`apps/api/src/decisioning/decision-pipeline.service.ts`) stores it as `{ status: 'unavailable', reason }`. `ProviderUnavailable` does not carry the mode. Each provider factory resolves its mode from `<CATEGORY>_MODE` through `resolveMode` (`apps/api/src/integration-hub/provider-mode.ts`).
- **What the staff checks table already does.** It badges any row whose `providerMode` is set (`apps/staff/app/(shell)/case/[id]/page.tsx`), so it needs no change.

## Goals / Non-Goals

**Goals:**

- The case list and the case header show the offered terms once there is an offer, and the request otherwise.
- New decisions label their unavailable checks with the configured provider mode.

**Non-Goals:**

- Rewriting earlier decision records.
- The declined-case banner.
- Showing the offered terms anywhere else (the booking lists already use the accepted terms, since #74).

## Decisions

1. **Spec change, not a spec-is-right bug fix.** Why (grill Q1): `workflow-case-view` states that an unavailable check has "no provider mode", and no requirement covers offered terms on a case. Both capabilities change. `decisioning-decision-pipeline` already says the record holds "provider mode of each check", so it does not change.

2. **Store `offered_amount` (`numeric(18,2)`) and `offered_tenor_months` (`int`) on `cases`.** Both are nullable, and a CHECK constraint makes them both null or both set. Why (grill Q2): workflow cannot read offers without an import cycle. Working the terms out on each read (decision plus latest approved recommendation) would copy the offer rules into the list query.
   - `move()` sets the terms in the same update as the stage change, when the event is an approved `DecisionMade` that carries `recommendedTerms`. These are exactly the conditions under which self-service creates the offer.
   - `decide()` sets them when `action === 'approve'`, in the same update that moves the case to `offer`.
   - Nothing else changes them, and nothing clears them.

3. **Backfill in the migration.** The migration runs `UPDATE cases SET offered_amount = o.amount, offered_tenor_months = o.tenor_months FROM offers o WHERE o.tenant_id = cases.tenant_id AND o.application_id = cases.application_id`. Why (grill Q2): the F2 case already on Render, and every seeded offer case, show correctly without a reseed. This derives from rows already in the database, so it is not demo data (ADR-0008).

4. **API: `offeredAmount: string | null` and `offeredTenorMonths: number | null` on `CaseDto`.** `amount` and `tenorMonths` keep meaning the request. Why (grill Q3): adding fields only, so no client breaks. The list and the detail share `toDto`.

5. **Display wording.** Why (grill Q4): "Requested" matches the API docs and the recommendation dialog. A requested line that repeats the offer (F1) is noise.

   | When                                | Case header                                                 | List Amount cell                                  |
   | ----------------------------------- | ----------------------------------------------------------- | ------------------------------------------------- |
   | Offer that differs from the request | `₱120,000 over 36 months · requested ₱200,000`              | `₱120,000` above `36 months · requested ₱200,000` |
   | Offer that differs in tenor too     | adds ` over <requested tenor> months` to the requested part | same                                              |
   | Offer equal to the request          | `₱150,000 over 24 months`                                   | `₱150,000` above `24 months`                      |
   | No offer                            | `Requested ₱150,000 over 24 months`                         | `₱150,000` above `Requested · 24 months`          |

   Amounts are compared with `peso()`, which rounds to whole pesos. One small helper in the staff app formats both places.

6. **Unavailable checks record `configuredMode(category)`.** It is a new export of `integration-hub` that maps the category to `<CATEGORY>_MODE` (`credit-bureau` → `CREDIT_BUREAU_MODE`) and returns `resolveMode(...)`. The pipeline stores `{ status: 'unavailable', reason, providerMode }`. The `Checks` type gains `providerMode?: string` on the unavailable variant, because older records lack it. `checkRows` maps it with `?? null`. Why (grill Q5): one small function, against changing five wrapper adapters and their factories so that `ProviderUnavailable` carries the mode. `resolveMode` already validated the variable at boot, so it cannot throw here.

7. **Earlier decision records keep no mode.** Their rows stay unbadged. Why (grill Q6): decision records are immutable, and the spec says so explicitly.

8. **Tests.**
   - **API, in each capability's e2e file:**
     - Offered terms from `DecisionMade`, and the tenant isolation check, through the event bus in `workflow-case-tracking.e2e-spec.ts`.
     - The approver counter-offer through HTTP in `workflow-credit-approval.e2e-spec.ts`, which already has the referred-case, recommendation and approver helpers. The test is named after the `workflow-case-tracking` Scenario.
     - Unavailable checks in `workflow-case-view.e2e-spec.ts`.
   - **Staff:**
     - The counter-offer header and list rows use `recommendedApplicant` and approve through the API as the approver.
     - The outage badge uses a new `SYN-OUTAGE` submission. `referredApplication(request, 'SYN-OUTAGE')` already exists.

## Rejected

- **Read offers through `OffersService` from workflow.** This creates an import cycle (self-service already imports workflow). Using `forwardRef` would hide a layering problem.
- **Work out the offered terms on each read** from the decision and the latest approved recommendation. That duplicates the offer creation rules and adds per-row lookups to the list.
- **Overwrite the case's `amount` and `tenor_months` with the offer.** The request would be lost, and the spec, the API docs and the recommendation validation (an "approve" must equal the request) all rely on it.
- **Make `ProviderUnavailable` carry the provider mode**, set by each guarded adapter. Same result, but it touches five adapters and their factories.
- **The label "Applied for"**: the grill chose "Requested".
- **Changing the declined-case banner**: out of scope (grill Q7).

## Risks / Trade-offs

- [The case's offered terms drift from the offer row] → Both are written from the same events and conditions. The offer row is created asynchronously from the same `DecisionMade` and `CaseApproved`. The backfill covers rows from before this change.
- [The provider mode is read when the decision is made, not when the provider was called] → Both happen in the same process with the same environment. The mode cannot change without a restart.
- [Old outage decisions on Render still show no badge] → Accepted (grill Q6). A new outage case shows it.

## Migration Plan

One migration, `AddCaseOfferedTerms`:

- adds both columns and the both-or-neither CHECK constraint;
- backfills them from `offers`.

`down` drops the columns. Rollback is safe because nothing else reads them.
