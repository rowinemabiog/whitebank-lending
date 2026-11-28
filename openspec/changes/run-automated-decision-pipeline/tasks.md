# Tasks

## 1. Schema and contracts

- [x] 1.1 Add `matches: readonly { readonly listName: string; readonly summary: string }[]` to `ScreeningMatchFound` in `apps/api/src/common/events.ts`. Verify: typecheck passes.
- [x] 1.2 Create `apps/api/src/decisioning/decision.entity.ts` with `RuleSet` and `DecisionRecord`, following design.md "Tables". Use `numericTransformer` on `probability_of_default` and `@Check` for the outcomes. Verify: typecheck passes.
- [x] 1.3 Run `migration:run` first, then generate `CreateDecisioning` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateDecisioning`. Append to `up` the `decision_records_immutable()` function and the `BEFORE UPDATE OR DELETE … FOR EACH ROW` trigger, which raise an exception, and drop both first in `down`. Check that it creates both tables, the unique constraints and the checks, and nothing else. Verify: `migration:run` applies it on `whitebank_lending_18`.
- [x] 1.4 Add `PL` rule set version 1 for the demo tenant to `seedDemoData` in `apps/api/src/db/seed.ts`, using the parameters in design.md "Rules", with `ON CONFLICT DO NOTHING`. Verify: `db:seed` runs twice and leaves one row.
- [x] 1.5 Change `SYN-F1-PRIME`'s income `monthsOfHistory` from 24 to 72 in `apps/api/src/integration-hub/simulated/personas.ts`, and update the expectation in `apps/api/test/integration-hub-income-verification.e2e-spec.ts` (Scenario `Prime persona returns verified income equal to declared, labelled simulated`). Verify: that suite passes.

## 2. Implementation

- [x] 2.1 Create `apps/api/src/decisioning/evaluate.ts`: `RuleSetParameters`, `Facts`, the rule ids and trigger codes, `POLICY_REQUIREMENTS_NOT_MET`, and the pure `evaluate()` described in design.md "Pipeline" and "Rules". It follows the outcome order of decision 3, runs knockouts on whatever data arrived (decision 6), applies the automation rule (decision 9), and calls the injected `score` only when allowed. It computes borrower reason codes per decision 12. Verify: lint and typecheck pass.
- [x] 2.2 Create `decision-pipeline.service.ts` per design.md "Pipeline":
  - subscribe as `decisioning.pipeline`;
  - check for an existing record, and skip at `log` level for a missing product version;
  - gather the five checks with `Promise.allSettled`;
  - build facts per decisions 1, 2, 4 and 14, normalising Decimals to strings for jsonb;
  - insert with `ON CONFLICT DO NOTHING`, then publish `ScreeningMatchFound` (on a match) and `DecisionMade` with the payloads of decisions 12 and 13;
  - track in-flight runs and await them in `beforeApplicationShutdown`.

  Verify: lint and typecheck pass.

- [x] 2.3 Create `decisions.service.ts` (`findByApplication`, and `evaluate(input)` delegating to `evaluate.ts`), `decisioning.module.ts` and `index.ts` (exporting `DecisioningModule`, `DecisionsService`, the record type and the `evaluate` input and output types). Register the module in `app.module.ts`. Verify: lint, including module boundaries, typecheck and `pnpm --filter @whitebank-lending/api test` pass.

## 3. Scenarios (`apps/api/test/decisioning-decision-pipeline.e2e-spec.ts`)

Boot `AppModule`. Each test creates a fresh random tenant with `PL` version 1 (`live`, limit 300000.00, the seeded rates) and rule set version 1, by inserting through the entities. It publishes `ApplicationSubmitted` with `app.get(EventBus)` and a random application id, a birth date computed for the stated age, and the persona as applicant reference. It collects `DecisionMade` and `ScreeningMatchFound` with its own subscriber, and polls `DecisionsService.findByApplication`. "No second event" Scenarios wait a short settle time. `afterAll` deletes this suite's decision records with the trigger disabled inside one transaction. Evaluator Scenarios call `app.get(DecisionsService).evaluate(...)` with an injected score.

- [x] 3.1 Add the e2e test `F1 prime persona is approved with score 742 and every rule passing`. Verify: it passes.
- [x] 3.2 Add the e2e test `Duplicate submission is decided once`. Verify: it passes.
- [x] 3.3 Add the e2e test `Sanctions persona is declined by knockout, not scored, and escalated`. Verify: it passes.
- [x] 3.4 Add the e2e test `Applicant over 65 is declined by knockout`. Verify: it passes.
- [x] 3.5 Add the e2e test `Delinquency of 90 days is an existing default`. Verify: it passes.
- [x] 3.6 Add the e2e test `Income-mismatch persona is referred for income mismatch`. Verify: it passes.
- [x] 3.7 Add the e2e test `A score of 650 is referred`. Verify: it passes.
- [x] 3.8 Add the e2e test `Debt-to-income above 40% is referred`. Verify: it passes.
- [x] 3.9 Add the e2e test `Fraud persona is referred`. Verify: it passes.
- [x] 3.10 Add the e2e test `Unverified income is referred`. Verify: it passes.
- [x] 3.11 Add the e2e test `Amount above the auto-approval limit is referred`. Verify: it passes.
- [x] 3.12 Add the e2e test `Shadow automation refers an application the rules would approve`. Verify: it passes.
- [x] 3.13 Add the e2e test `Product without a rule set is referred`. Verify: it passes.
- [x] 3.14 Add the e2e test `Outage refers the case instead of declining it`. Verify: it passes.
- [x] 3.15 Add the e2e test `A sanctions match still declines when the bureau is unavailable`. Verify: it passes.
- [x] 3.16 Add the e2e test `Decision record carries versions and simulated labels`. Verify: it passes.
- [x] 3.17 Add the e2e test `Decision record cannot be updated`, which tries a raw SQL UPDATE and DELETE and expects both to reject. Verify: it passes.
- [x] 3.18 Add the e2e test `Another tenant's record is never returned`. Verify: it passes.
- [x] 3.19 Add the e2e test `Score below 600 declines with the score's negative reason codes`. Verify: it passes.

## 4. Docs and integration check

No repo doc lists modules or events beyond `events.ts`, and the API contract does not change.

- [x] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Check that the existing intake, workflow and platform-domain-events suites still pass with decisioning subscribed. Verify: both commands exit 0.
