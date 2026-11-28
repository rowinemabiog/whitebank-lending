# Tasks

## 1. Contract and module

- [x] 1.1 Create `apps/api/src/ai-scoring/scoring.service.ts` with `ScoringInputInvalid` (with a public `field`) and an `@Injectable() ScoringService` (types `ScoringInput`, `ScoreResult`, `ReasonCode` live in `cold-start-scorecard.ts`) per design.md "Contract" and "Validation". Verify: typecheck passes.
- [x] 1.2 Create `ai-scoring.module.ts` (provides and exports `ScoringService`) and `index.ts` (exports `AiScoringModule`, `ScoringService`, `ScoringInputInvalid` and the types). Import `AiScoringModule` in `app.module.ts`. Verify: lint (boundaries) and typecheck pass, and the `openapi.json is up to date` test passes with no diff.

## 2. Scorecard

- [x] 2.1 Create `cold-start-scorecard.ts` with the points table, reason catalogue, grade, PD and recommended terms per design.md, with a header comment that the calibration is synthetic and needs credit-risk sign-off. `ScoringService.score` validates, then delegates to it. Verify: typecheck passes.

## 3. Scenarios (`apps/api/test/ai-scoring-cold-start-scorecard.e2e-spec.ts`)

Boot `AppModule` and use `app.get(ScoringService)`, as the credit-bureau suite does with its client. Define the F1, thin-file and grade E fact sets once.

- [x] 3.1 Add the e2e test `F1 prime facts score 742 grade A`. Verify: it passes.
- [x] 3.2 Add the e2e test `Thin file scores a lower grade with a limited credit history reason`: score 610, grade C, first reason `LIMITED_CREDIT_HISTORY`, negative, borrower text "Limited credit history". Verify: it passes.
- [x] 3.3 Add the e2e test `Same facts give the same result`: two results are deep-equal, compared with Decimals as strings, and both have `modelVersion` `cold-start-v1`. Verify: it passes.
- [x] 3.4 Add the e2e test `F1 prime facts recommend the full request`: `probabilityOfDefault.toFixed(3)` is `0.018`, and the recommended terms are amount `150000.00` over 24 months. Verify: it passes.
- [x] 3.5 Add the e2e test `Grade C recommends half the request`: amount `100000.00`, 36 months, and the amount is less than the request. Verify: it passes.
- [x] 3.6 Add the e2e test `Grade E has no recommended terms`: score 450, grade E, `recommended` null. Verify: it passes.
- [x] 3.6b Add the e2e test `Request below a thousand pesos has no recommended terms`: F1 facts with amount `800.00` give grade A and `recommended` null (code review). Verify: it passes.
- [x] 3.7 Add the e2e test `Missing fact fails with an error naming it`: without `debtToIncome`, `score` throws `ScoringInputInvalid` with `field` `debtToIncome` and a message containing `debtToIncome`. Verify: it passes.
- [x] 3.8 Add the e2e test `F1 prime facts give three positive reasons`: codes in order `STRONG_CREDIT_RECORD`, `LOW_DEBT_TO_INCOME`, `STABLE_EMPLOYMENT`, all `positive`, with non-empty staff and borrower text. Verify: it passes.
- [x] 3.9 Add the e2e test `Borrower text contains no feature names`: for the three fact sets, no `borrowerText` matches any of the six field names or any reason code (case-insensitively), or `/\d/`. Verify: it passes.

No docs change: AGENTS.md already maps AIS to `ai-scoring`, and no doc lists the existing modules. The synthetic-calibration warning lives in the scorecard source and the spec.

## 4. Integration check

- [x] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- `/spec-review`, the manual check (no endpoint: boot the API and confirm it starts with `AiScoringModule`), then `/code-review` in a fresh subagent.
- `/openspec-archive-change`, then check what changed in `openspec/specs/`.
- Pre-merge sync, push, and open the PR with `Closes #13`.
