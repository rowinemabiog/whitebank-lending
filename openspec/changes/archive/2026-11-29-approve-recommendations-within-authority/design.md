# Design

## Context

- #56 added `case_recommendations` and the `approval` stage. `CasesService.recommend` moves a case `review` → `approval` under a `pessimistic_write` lock with a staff-actor history entry. No event and no staff action moves a case out of `approval` yet. `CaseRecommendation` keeps `recommended_by_user_id`.
- Self-service creates the offer only in `OffersService.offer()` on `DecisionMade` `approved` (`offers.service.ts:131`): one insert `orIgnore` on `UQ_offers_tenant_application`, the pinned version's fee and core product, then `quoteIfMissing`. A core outage leaves the figures null and quotes again on read. `OfferAccepted` → documents (agreement) → `AgreementSigned` → booking reads the accepted offer. Nothing downstream reads the AI terms, so an offer at other terms flows through unchanged.
- `self-service` already imports `workflow` (`CasesService.stageOf`), so `workflow` cannot import `self-service`. An event is the only allowed direction (ADR-0001 R2, ADR-0005).
- The auth guard loads the `StaffUser` row with the session and builds `StaffPrincipal` (`platform/auth.ts`). The seed's `staff_users` insert is `ON CONFLICT DO NOTHING`. Rina's "Authority ₱1,000,000 · grades A–C" is only her `unit` text.
- `ProductsService.getVersion` returns the pinned version with its grade rates. A referral's decision record holds the grade and, for grades A–C, AI terms at that grade's rate.
- The seeded `PL` v1 allows 20,000–500,000. Seeded Rina's ₱1,000,000 limit cannot be exceeded through a recommendation on it, so the limit Scenario uses a test approver with a lower limit.
- The staff `approvals` route exists in `lib/nav.ts` (approver, compliance) and is Rina's landing page, rendered today by the `[route]` placeholder. The booking page shows the server-action pattern: an inline `'use server'` action, then `redirect('…?error=<code>')`, with the code mapped to fixed text.
- Core's simulated quote for 120,000.00 / 36 / 19.20 is installment 5,253.33, interest 69,120.00, total 189,120.00, EIR 37.67 (computed with `SimulatedCoreBanking.quote`).

## Goals / Non-Goals

**Goals:** approver authority on staff users; approve or return a recommendation with authority and segregation-of-duties checks; the history entries; `CaseApproved` and the offer it creates; the approvals list endpoint and screen; the seeded authority; F2 end to end.

**Non-Goals:** a tenant approval matrix, credit committee, the override threshold and second approver, confirming a decline, the borrower rejecting a counter-offer, buttons on the case screen, a confirmation dialog, a note on return.

## Decisions

1. **Authority lives on the staff user.** The migration adds `staff_users.approval_limit numeric(18,2) NULL` and `approval_grades text[] NULL`, with `CHK_staff_users_approval` (both null, or both set with `approval_limit >= 0`, `cardinality(approval_grades) > 0` and `approval_grades <@ ARRAY['A','B','C','D','E']`). `StaffPrincipal` gains `approvalAuthority: { limit: Decimal; grades: string[] } | null`, set by the guard from the row it already loads. Why: the grill chose it. One limit and grade set per user covers F2 and the prototype. A tenant matrix by product, exception type and delegated level (`LND-WF-004` in full) is Phase 2 and can replace these columns without changing the route.
2. **The check compares the recommendation's amount and the decision's grade.** `amount <= limit`, and `grade ∈ grades`. A null grade (no score) or a null authority is above authority. Why: the prototype's rule (`rc.amount > limit || !grades.includes(a.grade)`). Without a grade the bank has no risk view, so an individual approver must not approve it.
3. **The approved rate is the pinned product version's rate for the decision's grade.** For a referral with AI terms this equals the decision record's AI rate (19.20 for F2, grade C). It also covers a grade D or E case that has no AI terms, for an approver allowed those grades. If the version has no rate for the grade, the approve fails with a 500, as the pipeline does. Why: the approver changes amount and tenor, never pricing (grill Q3). Reading the version's rate gives the same number in every case.
4. **One route, two actions.** `POST /v1/cases/{id}/approval` takes `ApproveCaseDto { action: 'approve' | 'return' }` (`@IsIn`) and answers 201 with `CaseApprovalDto { action, stage, decidedBy, decidedAt }`. The order of checks:
   - role guard (`approver`, else 403)
   - `ParseUUIDPipe` and the DTO (400)
   - in one transaction:
     - the tenant's case under `pessimistic_write` (none → 404)
     - stage ≠ `approval` → 409 `The case is in <stage>, not approval`
     - the latest recommendation's `recommended_by_user_id` = the user → 403 `You recommended this case; another approver must decide it`
     - for `approve`:
       - `decline` → 422 `A decline recommendation can only be returned`
       - read the decision record and the product version
       - outside authority → 403 `Above your authority: ₱<amount> at grade <grade>. Your limit is ₱<limit>, grades <A, B, C>.` (`with no grade` when the case has none, or `Above your authority: you have no approval authority.`)
     - write the decision onto the recommendation row, update the stage, insert the activity
   - commit, then publish `CaseApproved` for `approve` only

   Why: the lock serializes concurrent decisions, so the second sees `offer`/`review` and gets 409. That also makes "a second approval changes nothing" a 409. All checks run under the lock because they depend on the latest recommendation, which a return-and-recommend could change. The detail texts are fixed in the service. `ForbiddenException` with a detail still renders as a problem (ADR-0004).

5. **The segregation-of-duties check applies to both actions** and compares user ids, not roles. Why: grill Q7. Returning your own recommendation is still deciding on it, and one check is simpler than two rules.
6. **The decision is stored on the recommendation row.** The migration adds `approval_action text NULL CHECK IN ('approve','return')`, `decided_by_user_id uuid NULL`, `decided_by_name text NULL` and `decided_at timestamptz NULL` to `case_recommendations`, with `CHK_case_recommendations_decided` (all four null or all four set). Case detail does not expose them; the history shows the decision. Why: grill Q8. Each recommendation is decided at most once, and a return followed by a new recommendation makes a new row, so the trail for `LND-WF-005` maker-checker stays complete without a new table.
7. **History entries.** The actor is the approver's display name, with `event_id` null:
   - approve: `Approved counter-offer ₱120,000 / 36 months within authority` (`counter`) or `Approved ₱200,000 / 36 months within authority` (`approve`), `approval` → `offer`
   - return: `Returned to officer`, `approval` → `review`

   Whole pesos use the existing `wholePesos`. Why: the prototype's log line, with "officer" for our role name (grill Q10).

8. **`CaseApproved` and the stage move.** The approve transaction moves the case to `offer` itself. After commit, workflow publishes `CaseApproved { applicationId, approvedTerms: LoanTerms }`, added to `DomainEvents` in `common/events.ts` (a new event, ADR-0005 R5). No workflow handler listens to it, and `DECISION`'s `from` lists stay as they are. `OffersService` subscribes to `CaseApproved` with the same `offer()` body, taking terms from `approvedTerms`, and is tracked in `running` the same way. Why: grill Q9. `self-service` depends on `workflow`, so an event is the only direction allowed, and reusing the insert-`orIgnore`-then-quote path keeps one-offer-per-application and outage handling identical.
9. **`GET /v1/approvals`** in a new `ApprovalsController` (`@Roles('approver')`; compliance may read through the global GET rule) answers `ApprovalsDto { authority: { limit, grades } | null, cases: ApprovalCaseDto[] }`. `ApprovalCaseDto` extends `CaseDto` with `grade: string | null` and `recommendation: CaseRecommendationDto`. `CasesService.awaitingApproval(tenantId)` reads `inStage(tenantId, 'approval')`, then the waiting cases' recommendations oldest first in one query, keeping the last per case in a `Map`, and grades via `DecisionsService.findByApplication` per case. Why: grill Q12. It keeps `GET /v1/cases` and `/v1/me` unchanged. The per-case decision read is a few rows in Phase 1.
10. **Staff `approvals` screen** (`app/(shell)/approvals/page.tsx` + `loading.tsx`), a server component following the booking page:
    - `PageHeader` with group "My work" and the subtitle `Authority ₱1,000,000 · grades A–C` (whole pesos; grades as a range `A–C` when contiguous, otherwise joined with `, `) or `No approval authority`.
    - A table: Applicant (link to `/case/<id>`), Product, Requested (`₱200,000 / 36 months`), Grade (`—` when none), and Recommendation (`Counter-offer ₱120,000 / 36 months`, `Approve ₱200,000 / 36 months` or `Decline`, an `Override` pill, and `by Paolo Tan`). An approver also gets an actions column with a form per row: Approve (primary, left out for `decline`) and Return. The empty state is `No recommendations waiting`.
    - The inline server action posts `{ action }`, then redirects to `/approvals?done=approved|returned` or `/approvals?error=<code>`.

      | Response                                        | Code        | Text                                                                                                                                                                 |
      | ----------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
      | 403 with detail starting `Above your authority` | `authority` | `Above your authority. Your limit is ₱1,000,000, grades A–C.` (built from the page's own authority read, or `Above your authority. You have no approval authority.`) |
      | other 403                                       | `own`       | `You recommended this case. Another approver must decide it.`                                                                                                        |
      | 422                                             | `decline`   | `A decline recommendation can only be returned.`                                                                                                                     |
      | 404 or 409                                      | `stale`     | `This case is no longer waiting for approval.`                                                                                                                       |

      Any other status throws.

    - `done` shows a status message: `Approved. Offer sent to the borrower.` or `Returned to the officer.`

    Why: grill Q11. Buttons on the list match the issue. Codes in the URL, not the API's text, follow the booking page and never reflect arbitrary text from a link.

11. **Seed.** After the persona insert, `UPDATE staff_users SET approval_limit = 1000000.00, approval_grades = '{A,B,C}' WHERE tenant_id = $1 AND username = 'approver'` on every run. Why: grill Q14. `ON CONFLICT DO NOTHING` would never reach existing databases.
12. **Tests.**
    - API e2e (`workflow-credit-approval.e2e-spec.ts`) sets up like `workflow-recommendation.e2e-spec.ts`: random tenants with `PL` v1 and rule set v1, an officer, and approvers inserted with the authority each Scenario names. The `SYN-F2-THIN` submission goes through `IntakeService`, and the officer recommendation goes through the API. `CaseApproved` is observed with `bus.on`.
    - The F2 Scenario reuses `statement-world` fixtures and the channel routes, as `documents-statement-upload.e2e-spec.ts` and `booking-core-booking.e2e-spec.ts` do.
    - Playwright uses `referredApplicant(request)` plus an officer recommendation through the API (new helper `recommendedApplicant(request, persona)`), so the tests never touch seeded cases. The `SYN-OUTAGE` case is referred without a grade.

    Why: Jest and Playwright share the worktree database. Playwright test names avoid "Synthetic Applicant …".

13. **Docs.** No ADR or integration-hub change. The specs carry the behavior.

## Rejected

- **A tenant approval-matrix table now:** no screen configures it in Phase 1, and F2 needs one limit (grill Q1).
- **Authority from `/v1/me`:** changes `platform-staff-identity` for one screen. `GET /v1/approvals` returns it instead.
- **Approval only, no return:** the case would stay stuck after a bad recommendation, and return costs a few lines (grill Q4).
- **An idempotent 200 for a second approval:** recommend already answers 409 for the same situation, and a second approver's click is not the same request (grill Q6).
- **A `case_approvals` table:** one decision per recommendation row is enough (grill Q8).
- **Re-publishing `DecisionMade` from workflow:** that event belongs to decisioning and describes the automated decision.
- **Self-service reading the recommendation through `CasesService`:** it would need a trigger anyway. The event carries the terms.
- **The decision record's AI rate:** it is null for grades D and E. The product version's grade rate is the same number whenever both exist.
- **Showing the API's detail text from the URL:** reflects arbitrary text from a crafted link.
- **Approve and Return on the case screen, and a confirmation dialog with core's repayment:** out of scope (grill Q11). The case screen keeps showing the recommendation read-only.

## Risks / Trade-offs

- [Authority is per user, not per product or exception type] → `LND-WF-004` is only partly met. The PR says so, and the route's contract survives a matrix.
- [A principal's authority is read at request time from the session's user row] → a changed limit applies on the next request. That is the intended behavior.
- [`CaseApproved` is at-most-once (ADR-0005)] → a crash between commit and delivery leaves a case in `offer` with no offer. That is the same gap F1 has with `DecisionMade`, with the same outbox upgrade path.
- [Per-case decision reads in `GET /v1/approvals`] → N small queries. Fine for Phase 1 queue sizes; a join if the queue grows.

## Migration Plan

One additive migration (nullable columns and two checks). Rollback is `migration:revert`. The seed sets Rina's authority on the next run.

## Open Questions

None.
