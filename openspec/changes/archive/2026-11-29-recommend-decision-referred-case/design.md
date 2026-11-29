# Design

## Context

- `decision-pipeline.service.ts:169` computes recommended terms (the score's amount and tenor, plus the grade's rate from the pinned product version) only when the outcome is `approved`. A referred record stores none, and the `decisioning-decision-pipeline` spec requires that ("A referral SHALL carry … no recommended terms").
- The cold-start scorecard (`ai-scoring/cold-start-scorecard.ts`) gives terms for grades A to C: the requested amount × 1, 0.8 or 0.5, rounded down to the thousand, at the requested tenor. Every contribution is a multiple of 10, so the PRD's "612" cannot occur. #55's `SYN-F2-THIN` scores 620 − 60 (thin) + 40 (DTI 10.7%) + 20 (36 months employed) − 10 (36-month tenor) = 610 (C). For ₱200,000 over 36 months that gives AI terms of ₱100,000 over 36 months at 19.20%, the same as the prototype's `aiRec` for Joel.
- `workflow` owns `cases` and `case_activity`. Every stage change so far comes from a domain event (`cases.service.ts` `move()`), with actor `System`, under a `pessimistic_write` row lock.
- `CasesController` (`@Roles('branch','officer','approver')`) already reads `IntakeService` and `DecisionsService`, and `workflow.module.ts` imports `ProductsModule`, `IntakeModule` and `DecisioningModule`. `ProductsService.getVersion(tenantId, code, version)` returns the pinned version's limits.
- The global `ValidationPipe` (whitelist, forbidNonWhitelisted) returns 400 for shape errors. Business rules return 422 (`UnprocessableEntityException`, as in `bookings.service.ts`). `IsMoney` validates decimal strings (ADR-0003).
- The staff case page (`app/(shell)/case/[id]/page.tsx`) is a server component. Its stage strip already has an "Approval" step at index 3, and `Summary` already prints "Recommended: …" whenever `recommendedTerms` is set. The booking page shows the mutation pattern: an inline server action, then `redirect('…?error=<code>')`.
- #55 (PR #59, branch `feat/55-simulated-bank-statement-analysis-adapter`, not merged) adds `SYN-F2-THIN` (thin file with one ₱6,000 card, payroll income verified for 36 months) and a Scenario to the `decisioning-decision-pipeline` referral-trigger requirement. Its change is archived on that branch, so its spec edits are already in `openspec/specs/` here.

## Goals / Non-Goals

**Goals:** AI terms stored on referrals; the officer's recommendation route with product-limit and override rules; the `approval` stage; the history entry; the recommendation in case detail; the recommend card on the case screen; a referred F2 demo case.

**Non-Goals:** the approver's approve or return (#58), the second-approver override threshold (#58), document requests (#57), credit memo, work queues, SLA timers, a recommended rate.

## Decisions

1. **The decision record stores the AI terms for a referral too.** In the pipeline, terms are computed when `ev.outcome !== 'declined'` and `score?.recommended` is set. The record stores them, and `DecisionMade.recommendedTerms` stays `outcome === 'approved' ? terms : null`. Why: the AI recommendation sits in the immutable decision record next to the score it came from, so a reviewer or model monitoring sees exactly what the officer was compared against (`LND-AIS-011`). Keeping the event unchanged means self-service makes no offer for a referral, and `platform-domain-events` stays as it is. A shadow-mode referral whose rules said `approved` now also keeps its terms, which is correct: those are the AI terms. When the product version has no rate for the grade, a referral stores no AI terms; only an approval still fails.
2. **No AI terms counts as an AI decline.** With grade D or E, or no score (outage, no rule set, missing data), any `approve` or `counter` is an override and a `decline` is not. Why: the prototype's `differs` rule treats a decline and "no terms" alike, and an officer approving a case the model would not price should have to justify it.
3. **What each decision means:**
   - `approve`: amount and tenor are required and must equal the case's requested amount and tenor (422 otherwise).
   - `counter`: amount and tenor are required and must lie within the pinned product version's `minAmount`–`maxAmount` and `minTenorMonths`–`maxTenorMonths` (422 otherwise). No check that it differs from the requested terms.
   - `decline`: amount and tenor are not allowed (422).

   Override = (`decline` and AI terms exist) or (`approve`/`counter` and (no AI terms, or amount ≠ AI amount, or tenor ≠ AI tenor)). Amounts compare as `Decimal`.
   Why: #58's approver needs unambiguous terms, and "approve" has to mean the borrower's own request.

4. **Order of checks** in `POST /v1/cases/{id}/recommendation`:
   - role guard (`officer`, else 403)
   - `ParseUUIDPipe` and DTO shape (400)
   - the tenant's case (none → 404)
   - stage ≠ `review` → 409
   - decision/terms presence (a `null` counts as absent) → 422
   - `approve` equal to the requested terms → 422
   - the product version and decision record read, then `approve`/`counter` within product limits → 422
   - override without a reason code → 422
   - in one transaction: the case row under `pessimistic_write`, stage re-checked (≠ `review` → 409), insert the recommendation, update the stage, insert the activity, commit, 201

   Why: the lock makes two concurrent recommendations serialize, so the second sees `approval` and gets 409. Every check uses data that never changes on the case (requested terms, pinned product version, decision record), so it runs before the lock. Nothing is written on a 422, and the transaction holds one connection and the lock only for the writes.

5. **Reason codes are a fixed enum of six**, with codes in the API and labels in workflow, for the history text and the staff page:
   - `VERIFIED_INCOME`: Verified income supports a higher amount
   - `DEPOSIT_RELATIONSHIP`: Strong deposit relationship with the bank
   - `ADDITIONAL_DOCUMENTS`: Additional documents reduce risk
   - `COLLATERAL_OR_GUARANTOR`: Collateral or guarantor offered
   - `POLICY_EXCEPTION`: Policy exception approved by credit policy
   - `HIGHER_RISK`: Risk higher than score suggests

   A code sent with a recommendation that is not an override is accepted and stored, with `override = false`. Why: the prototype's `REASON_CODES`. The prototype names the tenant ("Kalinaw"); the label is made tenant-neutral. A fixed list is enough until a tenant configures its own.

6. **The rationale is required on every recommendation**: `@IsString() @Length(1, 2000)`, trimmed-empty refused with `@Matches(/\S/)`. Why: PRD 7.4 requires a free-text rationale with an override, and the issue lists it as a field. Requiring it always keeps the rule simple, and the approver reads it either way.
7. **New table `case_recommendations`**, several rows per case (#58's return lets the officer recommend again):
   - Columns: `id uuid`, `tenant_id`, `case_id`, `decision text CHECK IN ('approve','counter','decline')`, `amount numeric(18,2) NULL`, `tenor_months int NULL`, `reason_code text NULL CHECK IN (…six…)`, `rationale text`, `override boolean`, `ai_amount numeric(18,2) NULL`, `ai_tenor_months int NULL`, `recommended_by_user_id uuid`, `recommended_by_name text`, `created_at timestamptz DEFAULT now()`.
   - Constraints: a composite FK `(case_id, tenant_id)` → `cases(id, tenant_id)`; a CHECK that `amount` and `tenor_months` are both null exactly when `decision = 'decline'`; a CHECK that `ai_amount` and `ai_tenor_months` are both null or both set; and an index on `(tenant_id, case_id, created_at)`.
   - Case detail returns the latest row by `created_at, id`.

   Why: one row per act keeps the full trail for `LND-AIS-011` monitoring, and the AI snapshot makes each override readable on its own. No domain event: #58 reads it inside `workflow`.

8. **History entry.** The actor is `staff.displayName` and the action is `Recommended approval ₱200,000 / 36 months`, `Recommended counter-offer ₱120,000 / 36 months` or `Recommended decline`, plus ` · override: <label>` for an override. The time is the transaction's `new Date()`, the stage moves from `review` to `approval`, and `event_id` is null. The rationale never goes into the history. Whole pesos are formatted with `Intl.NumberFormat('en-PH')` on the integer part. Why: matches the prototype's log line. Free text may hold personal data, so it stays on the recommendation row, which the API shows only to the applications roles.
9. **The `approval` stage** joins `CASE_STAGES` after `review`. The migration recreates `CHK_cases_stage`, `CHK_case_activity_stage_before` and `CHK_case_activity_stage_after`. `CASE_ACTIONS` is keyed by event transitions, so `approval` gets no entry there: its action text comes from decision 8 and `CASE_ACTIONS` is typed to exclude it. No event's `from` list includes `approval`. The `StagePill` label is "Approval" with the warning tone, and the case page maps `approval: 3` in `STAGE_INDEX`. Why: the PRD lists approval as a stage (`LND-WF-001`), and the prototype moves the case to Approval.
10. **Case detail** adds `recommendation: CaseRecommendationDto | null` with `decision`, `amount`, `tenorMonths`, `reasonCode`, `override`, `aiTerms { amount, tenorMonths } | null`, `rationale`, `recommendedBy` (display name) and `recommendedAt`. The POST answers 201 with the same DTO. The `CaseDecisionDto.recommendedTerms` description becomes "The AI terms; null when declined or not priced". Why: additive (ADR-0004), and one DTO serves the screen and #58.
11. **The staff case screen follows the prototype's "Next action" card** (`actionsCard` in the prototype), at the top of the right column:
    - `getMe().roles` includes `officer` and the stage is `review` → "Review the evidence, then request more information or send a recommendation to an approver." and a primary "Recommend decision" button. "Request information" and "Credit memo" are left out (#57, `LND-WF-008`).
    - The button opens a native `<dialog>` (`showModal()`, client component `components/recommend-dialog.tsx`), styled after the prototype's modal: title "Recommend a decision", subtitle "AI recommendation: approve ₱100,000 over 36 months. A different recommendation needs a reason code." (or "No AI terms: any approval or counter-offer needs a reason code."), then a Recommendation select (Counter-offer, Approve as requested, Decline), Amount (₱) (number, whole pesos with step 1, defaulting to the AI amount or else the requested amount), Tenor (months) (defaulting to the requested tenor), a Reason code select ("Select a reason" plus the six labels), a Rationale textarea, and a footer with Cancel and "Send to approver".
    - The form posts through `useActionState` to the server action in `case/[id]/actions.ts`. The amount is sent as `${whole}.00`; for `approve` the requested terms are sent; for `decline` no terms. Success revalidates and redirects to `/case/<id>`. A refusal returns `{ error, values }`: the dialog stays open, shows the message with `role="alert"` and keeps the values. The form is keyed on that result, because React resets a form after its action and a `<select>` ignores a new `defaultValue`; the form body is keyed on each opening too, so Cancel and reopen starts clean. Messages: 422 whose detail starts "This differs" → "This differs from the AI recommendation. Choose a reason code."; 422 starting "Outside the product" → "Amount or tenor is outside the product's limits."; any other 422 or a 400 → "Check the recommendation and try again."; 409 or 404 → "This case is no longer in review.". Any other status throws.
    - Stage `approval` with a recommendation → the same card says "<officer> recommends a counter-offer of ₱120,000 over 36 months" (or "approval of …", or "decline"), "Override reason: <label>" for an override, and the rationale. The approver's actions come with #58.
    - Anything else → "No action for your role at this stage." The F6 "no buttons" Scenario still holds.

    Why: the user asked to copy the prototype after the first PR used an inline card. The dialog keeps the values after a refusal, which a server redirect could not. The problem `detail` openings stay the contract between the API and the page.

12. **Demo seed:** `Synthetic Applicant Two` becomes a `DECIDED_PERSONAS` entry: `SYN-F2-THIN`, ₱200,000 / 36 months, declared ₱56,000, aged 27, web, no CIF, waiting for stage `review` or `approval` (so a re-seed after a demo recommendation does not fail). The raw row `…c002` is removed from `DEMO_CASES` and added to the `DELETE` of raw rows, which F1 and F6 did the same way. The seed keeps six cases, and the `workflow-case-tracking` Scenarios stay unchanged. Why: the same applicant, amount, tenor and channel as before, now backed by a real decision.
13. **Tests never recommend on a seeded case.** API e2e tests create random tenants with product, rule set and staff, as in the other workflow suites, and submit `SYN-F2-THIN`, `SYN-OUTAGE` or `SYN-F1-PRIME` through `IntakeService` or the channel API. Playwright submits `SYN-F2-THIN` (₱200,000 / 36, declared ₱56,000, birth date 27 years ago) through the channel API with the name `Synthetic Referred Applicant <timestamp>`, using a new `referredApplicant(request)` helper in `apps/staff/e2e/applicants.ts`. The 403 Scenario uses seeded Two because it changes nothing. Why: Jest and Playwright share the worktree database.
14. **Stacked on #55.** This branch is built on #55's PR head (`feat/55-simulated-bank-statement-analysis-adapter` at `32f9382`) for `SYN-F2-THIN`. Both changes modify `decisioning-decision-pipeline`: #55 the referral-trigger requirement, #56 "Referrals carry no borrower reasons or terms" and "Reproducible decision record". They are different requirements, so archiving one after the other applies cleanly. After #55 merges: `git rebase --onto origin/main 32f9382` (or the PR's final head if it moves), re-run the checks, then push and open the PR. Why: the user chose to stack over waiting. It is a deliberate exception to "two open changes never touch the same capability", and it goes in the PR body.
15. **The borrower sees `in_review` while a case is in `approval`.** `application-status.service.ts` `STAGES` gets `approval: IN_REVIEW`, and the `self-service-application-status` requirement "Status while reviewed or offered" lists `approval` next to `submitted` and `review`. Why: from the borrower's side the case is still in human review. The approver's decision becomes visible as `offer_ready` when #58 makes the offer. A separate "awaiting approval" status would expose an internal stage, which that spec forbids.
16. **The API rate limit is configurable for the staff e2e suite.** `ThrottlerModule` reads `THROTTLE_LIMIT` (requests a minute per IP, default 100 when unset or not a number), and the Playwright API webServer sets it to 10000. Why: the staff suite runs every test against one API process from one IP, and with this change's tests the last minute of the run goes past 100 requests (429 on `GET /v1/me`). Production and the Jest suites keep 100. The user chose this over trimming the tests, so the next issue that adds staff tests does not hit the same limit.
17. **The Decision summary draws the prototype's score scale** (`decisionCard`): a bar from 450 to 820 (the cold-start-v1 range) with red below the rule set's `declineBelow`, gold up to `approveFrom` and green from there, a marker at the score, and the caption "Bands from rule set PL v1: decline below 600 · refer 600–699 · approve 700+". Case detail adds `decision.bands { declineBelow, approveFrom }` from the rule set version the decision used (`DecisionsService.bands`), null without one. Why: the user asked for it during review. The officer reviewing a referral sees where 610 sits; the gap predated this change, and the bands were not in the API.
18. **Docs:** `apps/api/.env.example` documents `THROTTLE_LIMIT`. Nothing else outside the specs. `docs/integration-hub.md` is unchanged (no adapter change).

## Rejected

- **Workflow re-scores the stored facts at recommend time:** the AI view would not sit in the immutable decision record and could drift from what the case screen showed.
- **No AI terms on referrals (every approve or counter is an override):** loses the prototype's ₱100,000 comparison and makes every F2 recommendation an override.
- **Publishing referral terms in `DecisionMade`:** self-service would need a new guard, and `platform-domain-events` would change for no consumer.
- **A configurable reason-code table:** no tenant configures it in Phase 1.
- **Rationale only on overrides:** PRD 7.4 asks for it on overrides, the issue on every recommendation; the simpler rule wins.
- **A `RecommendationMade` domain event:** no other module consumes it; #58 is in `workflow`.
- **The override threshold (₱50,000) and second approver:** #58 (maker-checker).
- **A Work queues screen:** All applications → In progress lists review cases.
- **An inline card in the left column (the first version of this PR):** differed from the prototype and lost the values after a refused recommendation.
- **The `popover` attribute instead of `<dialog>`:** no JavaScript, but not modal and cannot stay open across the server action's result.
- **Adding `SYN-F2-THIN` in this change:** #55 already adds it with the same figures.
- **A borrower status of its own for `approval`:** exposes an internal stage. See decision 15.

## Risks / Trade-offs

- [#55 is amended before merging] → the `rebase --onto` drops its old commits. If #55 changes the persona's figures, the score and terms Scenarios here fail and are caught by the checks before pushing.
- [The page tells 422s apart by detail text] → a changed message falls back to the generic "Check the recommendation" alert. The texts are fixed in the service next to the checks, and the Playwright test pins the reason alert.
- [Existing referred records keep no AI terms] → records are immutable. Cases decided before this change show "No AI terms" and treat every approval as an override. The demo seed re-runs on a fresh database, and dev databases can `wt.sh resetdb`.
- [Each Playwright run leaves extra `Synthetic Referred Applicant …` cases in `approval` or `review`] → no suite counts them, and `wt.sh resetdb` clears them.
