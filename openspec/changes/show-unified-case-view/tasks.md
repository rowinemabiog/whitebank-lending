# Tasks

## 1. Schema and contract

- [ ] 1.1 Add `recommendedAmount` (`recommended_amount`, numeric(18,2)), `recommendedTenorMonths` (`recommended_tenor_months`, int) and `recommendedAnnualRate` (`recommended_annual_rate`, numeric(9,6)) to `DecisionRecord` in `apps/api/src/decisioning/decision.entity.ts`. All three are nullable, the money and rate columns use `numericTransformer` (`Decimal`), and a `@Check('CHK_decision_records_recommended_terms', …)` keeps them all null or all set. Run `migration:run` first, then generate `AddDecisionRecommendedTerms`. Check that it adds only those columns and that check. Verify: `migration:run` applies it on `whitebank_lending_19`.
- [ ] 1.2 In `apps/api/src/workflow/cases.controller.ts`, extend `CaseDetailDto` with `application` (nullable `CaseApplicationDto`: `customerRef`, `declaredMonthlyIncome`, `coreCustomerId` nullable, `consents[]` of `type`, `termsVersion`, `recordedAt`) and `decision` (nullable `CaseDecisionDto` per design.md decisions 1 and 3–5: outcome, rulesOutcome, decidedAt, ruleSetVersion, modelVersion, score, grade, probabilityOfDefault, `ruleResults[]` with an enum `id`, `triggers[]`, `scoreReasons[]` without borrower text, `borrowerReasonCodes[]`, nullable `recommendedTerms`, `checks[]`). Document everything with `@nestjs/swagger`, using enums for outcome, rule id, kind, result, trigger code, check category and provider mode. Export `CHECK_CATEGORIES`, `RULE_IDS` and `TRIGGER_CODES` as values from `decisioning/index.ts` for the enums, and move `formatRateKeepingPrecision` from `products.controller.ts` to `common/money.ts` so workflow can use it (ADR-0001 R2). Regenerate `openapi.json` with `openapi:emit`. Verify: lint and typecheck pass, and the `openapi.json is up to date` test passes.

## 2. Implementation

- [ ] 2.1 In `decision-pipeline.service.ts`, write `recommendedTerms`'s amount, tenor and annual rate (`Decimal`s, unconverted) into the three new columns of the inserted record, or null. Verify: typecheck passes.
- [ ] 2.2 Import `IntakeModule` and `DecisioningModule` in `workflow.module.ts`. In `CasesController.get`, load `IntakeService.get` and `DecisionsService.findByApplication` for the case's tenant and application in parallel, and map them per design.md decisions 2–5. The check summaries come from a small pure function in workflow that takes the record's `checks` and `facts`. Never map birth date, full name or disbursement account. Verify: lint and typecheck pass.
- [ ] 2.3 In `apps/api/src/db/seed.ts`, drop c003 and c004 from `DEMO_CASES` and add `seedDecidedCases` per design.md decision 7: delete the old fixed-id rows, boot an application context, submit the missing personas through `IntakeService.submit`, poll until each case reaches its stage (throw after 10 s, naming the persona label and the stage reached, without personal data), then close. Call it from `seedDemoData` after its transaction commits. Verify: `db:seed` runs twice on the worktree database and leaves Three in `offer` and Four in `declined` with one decision record each.
- [ ] 2.4 Create `apps/staff/app/(shell)/case/[id]/page.tsx` and `loading.tsx` per design.md decisions 9–14: `requireRoute('apps')`; `notFound()` on a 404, or a 400 from a malformed id; header facts, stage strip, banner, decision summary, rule results with the label map, the checks table with "Simulated" or "Sandbox" badges, and activity newest first. Reuse `PageHeader`'s breadcrumb pattern, `StagePill`, the peso and time formatters from the `apps` page (move them to `lib/format.ts` when two pages need them), and the prototype tokens already in `globals.css`. No buttons. Verify: staff lint, typecheck and build pass.
- [ ] 2.5 On `apps/staff/app/(shell)/apps/page.tsx`, make the applicant name a `next/link` to `/case/<id>`. Verify: staff typecheck passes.

## 3. API Scenarios (`apps/api/test/workflow-case-view.e2e-spec.ts`)

Boot `AppModule` with `IDENTITY_MODE=simulated`. Seeded-data Scenarios sign in as the seeded users and find Three, Four and One by display name. Tenant-only Scenarios use fresh random tenants with the `PL` product, rates and rule set v1 inserted as in `decisioning-decision-pipeline.e2e-spec.ts`, plus their own `officer` user. They publish `ApplicationSubmitted`, poll until the case's stage moves, and clean up in `afterAll` (lifting the immutability trigger inside one transaction, as that suite does).

- [ ] 3.1 Add the e2e test `F1 case detail shows the application`, including a check that the JSON body contains no `birthDate`, `fullName` or `disbursementAccountRef` key. Verify: it passes.
- [ ] 3.2 Add the e2e test `Case without an application returns no application`. Verify: it passes.
- [ ] 3.3 Add the e2e test `F1 case shows score 742 (A) and every rule passed`. Verify: it passes.
- [ ] 3.4 Add the e2e test `F6 case shows the knockout and is not scored`. Verify: it passes.
- [ ] 3.5 Add the e2e test `F1 checks are labelled simulated`. Verify: it passes.
- [ ] 3.6 Add the e2e test `Unavailable checks show their reason` (fresh tenant, applicant reference `SYN-OUTAGE`). Verify: it passes.
- [ ] 3.7 Add the e2e test `A role without access gets 403 on the case view`. Verify: it passes.
- [ ] 3.8 Add the e2e test `Another tenant's case view returns 404` (tenant B is a fresh tenant with a decided `SYN-F1-PRIME` case). Verify: it passes.
- [ ] 3.9 Add the e2e test `Demo seed runs again without a second decided case` (call `seedDemoData` again, then list with status `all` and read both details). Verify: it passes.
- [ ] 3.10 In `apps/api/test/decisioning-decision-pipeline.e2e-spec.ts`, extend `Decision record carries versions and simulated labels` with the recommended terms 150000.00 / 24 / 14.40. Verify: it passes.
- [ ] 3.11 In `apps/api/test/workflow-case-tracking.e2e-spec.ts`, change `All list returns every case` per design.md decision 15. Verify: the whole suite passes.

## 4. Screen Scenarios (`apps/staff/e2e/workflow-case-view.spec.ts`)

- [ ] 4.1 Add the Playwright test `The F1 case shows 742 (A), all rules passed and simulated badges`. Verify: it passes.
- [ ] 4.2 Add the Playwright test `The F6 case shows the knockout and Not scored, with no actions` (assert zero `button` roles inside `main`). Verify: it passes.
- [ ] 4.3 Add the Playwright test `History appears newest first`. Verify: it passes.
- [ ] 4.4 Add the Playwright test `An undecided case says it is not decided yet`. Verify: it passes.

## 5. Docs and integration check

No repo doc lists routes, screens or seeded personas. `openapi.json` (1.2) is the only doc change.

- [ ] 5.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
