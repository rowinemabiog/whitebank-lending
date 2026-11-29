# Proposal

## Why

In F2, the officer's ₱120,000 / 36-month counter-offer waits in `approval`, and nothing moves it on. At step 07 the approver (Rina Aquino) approves within her ₱1,000,000 authority for grades A–C, and at step 08 the borrower accepts and signs the counter-offer. Today no approver can act, no authority exists, the officer could approve their own recommendation, and self-service only makes an offer from an automated approval's AI terms. This change, issue #58, delivers the approver's decision within authority (`LND-WF-004`, individual limits only), the approver as checker of the officer's recommendation (`LND-WF-005`, `LND-CMP-011`), and the counter-offer reaching the borrower as an offer with core-quoted disclosure figures (`LND-WF-009`, `LND-SS-002`).

## What Changes

- **Approver authority (`platform`).** A staff user may hold an approval limit (an amount) and a set of allowed grades. The signed-in staff principal carries them. The demo seed gives `approver` (Rina Aquino) ₱1,000,000.00 and grades A, B and C on every run. Other users hold none.
- **`POST /v1/cases/{id}/approval`** (`@Roles('approver')`, case in `approval`), with body `{ "action": "approve" | "return" }`:
  - `approve` checks the latest recommendation. Its amount must be at or below the user's limit, and the decision record's grade must be one of the user's grades. Otherwise the answer is 403 with a detail starting `Above your authority`. A case with no grade, or a user with no authority, is always above authority. A `decline` recommendation cannot be approved (422; confirming a decline is out of scope).
  - On success the case moves `approval` → `offer`, with a history entry by the approver: `Approved counter-offer ₱120,000 / 36 months within authority`, or `Approved ₱<amount> / <tenor> months within authority`. After commit, workflow publishes the new event `CaseApproved` with the application id and the approved terms (the recommended amount and tenor, at the pinned product version's rate for the case's grade).
  - `return` moves the case `approval` → `review` with the history entry `Returned to officer`. The officer can then recommend again.
  - The user who made the latest recommendation gets 403 for either action. Other roles get 403, an unknown or another tenant's case 404, and a case not in `approval` 409 (so a second approval changes nothing). The decision, who made it and when are stored on the recommendation.
- **`GET /v1/approvals`** (`approver`; compliance may read): the user's authority and the tenant's cases in `approval`, each with its grade and latest recommendation.
- **Offers from an approval (`self-service`).** On `CaseApproved`, self-service stores one offer at the approved terms with the product fee and core's quote, exactly as it does for `DecisionMade` `approved`. Acceptance, signing and booking then run unchanged.
- **Staff `approvals` screen.** Replaces the "Not in this release" placeholder. It shows the approver's authority and a table of cases waiting for approval: applicant (links to the case), product, requested terms, grade, recommendation with an Override pill, and who recommended it. Approve and Return buttons appear for an approver. A refusal shows as an alert above the table. Compliance sees the table without buttons.
- **Demo:** the full F2 runs through the API, from submission to `disbursed`, in one e2e test.

## Capabilities

### New Capabilities

- `workflow-credit-approval`: approver authority, approving or returning a recommendation, the authority and segregation-of-duties checks, the history entries, the `CaseApproved` event, the approvals list endpoint and the staff `approvals` screen, the seeded authority, and F2 from submission to disbursed.

### Modified Capabilities

- `self-service-offer-acceptance`: an offer is also created, once per application, from an approver's approved terms (`CaseApproved`), with the same fee, core quote and outage handling.

## Impact

- **Nest modules:**
  - `platform`: two nullable columns on `staff_users`, and the auth guard puts them on `StaffPrincipal`.
  - `workflow`: approval columns on `case_recommendations`, `approve`/`return` in `CasesService`, the approval route, a new `ApprovalsController` for `GET /v1/approvals`, and the `CaseApproved` publish.
  - `self-service`: `OffersService` also subscribes to `CaseApproved`.
  - `common`: `CaseApproved` added to `DomainEvents` (a new event, ADR-0005 R5).
  - `decisioning`, `booking`, `documents`, `products`: no change.
- **Database:** one migration adding `approval_limit numeric(18,2) NULL` and `approval_grades text[] NULL` to `staff_users`, plus `approval_action`, `decided_by_user_id`, `decided_by_name` and `decided_at` to `case_recommendations`.
- **API contract:** two new routes and their DTOs.
- **Staff app:** new `app/(shell)/approvals/page.tsx` and `loading.tsx`, with a server action.
- **Seed:** `db/seed.ts` sets the approver's authority.
- **Dependencies:** none.

## Out of scope

- A tenant approval matrix by product, exception type and delegated level (`LND-WF-004` in full, Phase 2). Credit committee routing (`LND-WF-010`).
- The ₱50,000 override threshold that needs a second approver.
- Confirming or making a decline at the approver. The borrower rejecting a counter-offer.
- Approve or Return buttons on the case screen. A confirmation dialog with the monthly repayment.
- A note on return.
