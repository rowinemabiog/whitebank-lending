# Proposal

## Why

In F2, a thin bureau file refers Joel's ₱200,000 application. At step 02 the loan officer reviews the score, reasons and rules. At step 06 they recommend ₱120,000 over 36 months, and because that differs from the AI's ₱100,000 they must give a reason code. Nothing lets staff act on a referred case yet. The case screen is read-only, a referred decision record keeps no AI terms to compare against, and the case has no stage after `review`. This change, issue #56, delivers the officer's recommendation for `LND-WF-006` (the reviewer screen shows the recommended decision and terms and is where the officer acts), override capture for `LND-AIS-011`, and the new `approval` stage for `LND-WF-001`.

## What Changes

- **AI terms on referrals (`decisioning`).** When a referred application was scored and the scorecard gives terms, the decision record now stores them: the scorecard's amount, the requested tenor and the grade's rate. `DecisionMade` for a referral still carries no terms, so self-service still makes no offer. For F2 that is ₱100,000 over 36 months at 19.20%.
- **`POST /v1/cases/{id}/recommendation`** (`@Roles('officer')`, case in `review`). It takes a decision (`approve`, `counter` or `decline`), an amount and tenor (required for `approve` and `counter`, not allowed for `decline`), an optional reason code from a fixed list of six, and a rationale (required).
  - `approve` must equal the requested terms. `counter` must sit within the pinned product version's amount and tenor limits.
  - It is an **override** when it differs from the AI terms: a decline while the AI has terms, or an approve or counter whose amount or tenor differs from the AI terms. With no AI terms, every approve or counter is an override. An override without a reason code is refused with 422.
  - The recommendation is stored with the AI terms it was compared against. The case moves from `review` to the new `approval` stage, with one history entry by the officer naming the decision, the terms and, for an override, the reason.
  - Errors: other roles get 403, an unknown or another tenant's case 404, a case not in `review` 409, and a business-rule failure 422.
- **Case detail** returns the latest `recommendation`. The decision's recommended terms are no longer documented as "null unless approved".
- **New case stage `approval`**, open, pill "Approval". No domain event moves a case out of it. The borrower's status shows `in_review` while the case waits for an approver.
- **History actor.** A staff action's entry names the staff user. Event-driven entries keep actor `System`.
- **Staff `case` screen.** As in the prototype, a "Next action" card. For an officer on a case in `review` it has a "Recommend decision" button that opens a "Recommend a decision" dialog: the AI recommendation, decision, amount, tenor, reason code and rationale fields, and "Send to approver". A refusal shows its reason in the dialog and keeps the values. In `approval` the card shows who recommended what. Other roles and stages see "No action for your role at this stage."
- **Score scale.** Case detail adds the rule set's score bands, and the Decision summary draws the prototype's scale: red, gold and green bands, a marker at the score, and a bands caption.
- **Demo seed.** The raw `Synthetic Applicant Two` row becomes a real `SYN-F2-THIN` submission (₱200,000 / 36 months, web, aged 27, declared ₱56,000) that the pipeline refers. The `SYN-F2-THIN` persona comes from #55.

## Capabilities

### New Capabilities

- `workflow-recommendation`: the officer's recommendation on a referred case, product-limit and override rules with reason codes, the move to `approval` with its history entry, roles and tenancy, the recommendation in case detail, the "Recommend decision" button and dialog on the case screen, and the referred F2 demo case.

### Modified Capabilities

- `decisioning-decision-pipeline`: a referral's decision record holds the AI terms when the score has them, and `DecisionMade` for a referral still carries none. Two requirements are modified: "Referrals carry no borrower reasons or terms" and "Reproducible decision record".
- `workflow-case-tracking`: the activity requirement names the staff user as actor for staff actions.
- `workflow-case-view`: the case screen allows the officer's recommend button. Case detail and the Decision summary add the rule set's score bands and scale.
- `self-service-application-status`: a case in `approval` shows the borrower `in_review`, as `review` does.

## Impact

- **Nest modules:**
  - `decisioning`: `decision-pipeline.service.ts` stores terms for referrals too. No schema change.
  - `workflow`: new `case_recommendations` entity, route and service method, the `approval` stage, and `recommendation` on case detail. Uses `ProductsService.getVersion` and `DecisionsService.findByApplication`, which are already imported.
  - `self-service`: `application-status.service.ts` maps `approval` to `in_review`. Its `STAGES` record covers every `CaseStage`, so it would not compile otherwise.
  - `products`, `intake`: no change.
- **Database:** one migration that creates `case_recommendations` (tenant-scoped, ADR-0002) and adds `approval` to the `cases` and `case_activity` stage checks.
- **API contract:** one new route, a new `CaseRecommendationDto`, `recommendation` on `CaseDetailDto`, and `approval` in the stage enums.
- **Staff app:** `app/(shell)/case/[id]/page.tsx` (Next action card), `case/[id]/actions.ts` (server action), `components/recommend-dialog.tsx` (dialog), `lib/recommendation.ts` (labels), `components/stage-pill.tsx` (Approval).
- **Seed:** `db/seed.ts`.
- **Config:** the API's rate limit reads an optional `THROTTLE_LIMIT` (default 100), which the staff Playwright suite raises, because the suite runs past 100 requests a minute with these tests.
- **Stacking:** built on #55 (`feat/55-simulated-bank-statement-analysis-adapter`), which adds `SYN-F2-THIN` and also modifies `decisioning-decision-pipeline`, in a different requirement. This PR opens only after #55 merges and this branch is rebased onto `origin/main`.
- **Dependencies:** none.

## Out of scope

- Credit memo (`LND-WF-008`), work queues and SLA timers (`LND-WF-002`, `LND-WF-003`). All applications → In progress already lists review cases.
- Approving, returning or declining at the approver (#58), and the ₱50,000 override threshold that needs a second approver (#58, maker-checker).
- Requesting documents and statement analysis (#57).
- A recommended rate: the approved rate stays the grade's rate.
