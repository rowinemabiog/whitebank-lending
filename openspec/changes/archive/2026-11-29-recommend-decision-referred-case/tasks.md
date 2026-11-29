# Tasks

## 1. Schema and contracts

- [x] 1.1 In `workflow/case.entity.ts`, add `approval` after `review` in `CASE_STAGES`, and add the `CaseRecommendation` entity with the columns, checks, composite FK and index of design decision 7, plus `RECOMMENDATION_DECISIONS` and `REASON_CODES` (code → label, design decision 5). Type `CASE_ACTIONS` to exclude `approval` (design decision 9). Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/AddCaseRecommendations`. Check that it only creates `case_recommendations` and recreates the three stage checks. Verify: `migration:revert` then `migration:run` succeeds on `whitebank_lending_56`.
- [x] 1.2 In `cases.controller.ts`, add `RecommendCaseDto` (`decision`, optional `amount` with `IsMoney`, optional `tenorMonths` int ≥ 1, optional `reasonCode` from the enum, `rationale` 1–2000 characters with a non-space) and `CaseRecommendationDto` (design decision 10). Add `recommendation` to `CaseDetailDto` and update the `recommendedTerms` description. Verify: typecheck passes.

## 2. Implementation

- [x] 2.1 In `decisioning/decision-pipeline.service.ts`, compute the terms whenever the outcome is not `declined` and the score has terms. Store them on the record, and publish them on `DecisionMade` only for `approved` (design decision 1). Verify: lint and typecheck pass.
- [x] 2.2 In `workflow/cases.service.ts`, add `recommend(staff, caseId, input)` following design decisions 2, 3, 4 and 8: one transaction, the case locked, 404 as null, 409, the 422 checks with fixed detail texts (`This differs from the AI recommendation…`, `Outside the product's limits…`), then the insert, stage update and activity insert. Add `latestRecommendation` to `get()`. Verify: lint, including module boundaries, passes.
- [x] 2.3 In `cases.controller.ts`, add `POST :id/recommendation` with `@Roles('officer')`, `ParseUUIDPipe`, 201 with `CaseRecommendationDto`, and documented 400, 403, 404, 409 and 422 responses. Map `recommendation` into the case detail. Verify: lint and typecheck pass.
- [x] 2.4 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the route, the two DTOs, `recommendation`, the `approval` enum value and the description change.
- [x] 2.5 In `db/seed.ts`, replace the raw `Synthetic Applicant Two` row with a `SYN-F2-THIN` decided persona that waits for `review` or `approval`, and delete the raw `…c002` row (design decision 12). Verify: `db:seed` runs twice on `whitebank_lending_56`, and Two is in `review` with a decision.
- [x] 2.5b In `self-service/application-status.service.ts`, add `approval: IN_REVIEW` to `STAGES` (design decision 15). Verify: typecheck passes.
- [x] 2.6 After `pnpm --filter @whitebank-lending/staff gen:api`, add `approval: ['Approval', WARN]` to `components/stage-pill.tsx`. In `app/(shell)/case/[id]/page.tsx`, add `approval: 3` to `STAGE_INDEX`, the "Recommend a decision" card with its server action, redirect and error alert, and the read-only "Recommendation" card (design decision 11). Verify: staff lint, typecheck and build pass.

## 3. Decisioning scenarios (`apps/api/test/decisioning-decision-pipeline.e2e-spec.ts`)

- [x] 3.1 Add the e2e test `A referral keeps the AI terms in its decision record only`. Check that the existing `Income-mismatch persona is referred for income mismatch` and `Decision record carries versions and simulated labels` still pass, and update any referral assertion that expected the record to hold no terms. Verify: the suite passes.

## 4. Recommendation scenarios (`apps/api/test/workflow-recommendation.e2e-spec.ts`)

Set up like `workflow-case-view.e2e-spec.ts`: random tenants A and B, each with the `PL` product (20000.00–500000.00, 6–36 months, seed rates), rule set v1 and an `officer` user with display name `Synthetic Officer One` and a session. Submit `SYN-F2-THIN` (aged 27, 200000.00 / 36, declared 56000.00) or `SYN-OUTAGE` through `IntakeService` and wait for the case to reach `review`. Each test uses a fresh application. `afterAll` deletes the test tenants' rows.

- [x] 4.1 Add the e2e test `Officer recommends a counter-offer with a reason code`. Verify: it passes.
- [x] 4.2 Add the e2e test `An approval must match the requested terms`. Verify: it passes.
- [x] 4.3 Add the e2e test `A decline with terms is refused`. Verify: it passes.
- [x] 4.4 Add the e2e test `A recommendation without a rationale is refused`. Verify: it passes.
- [x] 4.5 Add the e2e test `An amount outside the product's limits is refused`. Verify: it passes.
- [x] 4.6 Add the e2e test `An override without a reason code is refused`. Verify: it passes.
- [x] 4.7 Add the e2e test `A recommendation matching the AI terms needs no reason code`. Verify: it passes.
- [x] 4.8 Add the e2e test `Without AI terms every approval is an override`. Verify: it passes.
- [x] 4.9 Add the e2e test `The override and its reason code appear in the case history`. Verify: it passes.
- [x] 4.10 Add the e2e test `Approver and ops users get 403` (seeded users, seeded `Synthetic Applicant Two`). Verify: it passes.
- [x] 4.11 Add the e2e test `A case not in review returns 409`. Verify: it passes.
- [x] 4.12 Add the e2e test `Another tenant's case returns 404`. Verify: it passes.
- [x] 4.13 Add the e2e test `Concurrent recommendations move the case once`. Verify: it passes five runs in a row.
- [x] 4.14 Add the e2e test `A case in approval stays open and ignores a late decision` (publish `DecisionMade` on the bus). Verify: it passes.
- [x] 4.15 Add the e2e test `Case detail shows the recommendation and the AI terms`. Verify: it passes.
- [x] 4.16 Add the e2e test `The F2 demo case is referred with AI terms` (seeded data). Verify: it passes.

## 5. Modified-capability scenarios

- [x] 5.1 Check that `Each transition logs a System activity with stage before and after` (`workflow-case-tracking.e2e-spec.ts`) still passes unchanged. Verify: it passes.
- [x] 5.2 Check that `History appears newest first` (`apps/staff/e2e/workflow-case-view.spec.ts`) and every other existing case-tracking and case-view test still pass with the seeded Two now decided. Verify: both suites pass.

- [x] 5.3 In `apps/api/test/self-service-application-status.e2e-spec.ts`, add the e2e test `A case waiting for an approver still shows being reviewed`: submit `SYN-F2-THIN` (aged 27, 200000.00 / 36, declared 56000.00), wait for `review`, recommend `counter` 100000.00 / 36 as an `officer` staff user of the suite's tenant, then read the status. Verify: it passes, and the suite's other tests still pass.

## 6. Staff scenarios (`apps/staff/e2e/workflow-recommendation.spec.ts`)

- [x] 6.1 Add `referredApplicant(request)` to `apps/staff/e2e/applicants.ts`: submits `SYN-F2-THIN` as `Synthetic Referred Applicant <timestamp>` and returns the name once its case is in `review` (design decision 13). Verify: lint passes.
- [x] 6.2 Add the Playwright test `Officer sends a counter-offer from the case screen`. Verify: it passes twice in a row.
- [x] 6.3 Add the Playwright test `A missing reason code shows an error and keeps the case in review`. Verify: it passes twice in a row.
- [x] 6.4 Add the Playwright test `An approver sees no recommend form`. Verify: it passes, and the other staff suites still pass after it.

- [x] 6.5 Read the throttle limit from `THROTTLE_LIMIT` (default 100) in `app.module.ts`, set it to 10000 in the Playwright API webServer env, and document it in `apps/api/.env.example` (design decision 16). Verify: the full staff suite passes.

- [x] 6.6 Add `decision.bands` to case detail and draw the score scale with its caption in the Decision summary (design decision 17); update the `F1 case shows score 742 (A) and every rule passed` and `The F1 case shows 742 (A), all rules passed and simulated badges` tests. Verify: both pass.

## 7. Integration check

- [x] 7.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
