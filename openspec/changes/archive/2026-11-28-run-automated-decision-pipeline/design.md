# Design

## Context

Intake (#16) publishes `ApplicationSubmitted` with everything a decision needs: product code and pinned version, amount, tenor, declared monthly income, applicant reference and birth date. Workflow (#15) already moves a case on `DecisionMade`. integration-hub exports five guarded clients (`CreditBureauClient`, `KycClient`, `AmlClient`, `FraudClient`, `IncomeVerificationClient`). Each result carries `providerMode`, and every failure is a `ProviderUnavailable` with `category` (`credit-bureau`, `kyc`, `aml`, `fraud`, `income-verification`) and `reason`. ai-scoring exports `ScoringService.score()` (`cold-start-v1`, which gives a score, grade, probability of default, recommended amount and tenor, and reasons). products exports `ProductsService.getVersion()`, whose product terms include `autoApprovalLimit`, `automation` and per-grade `rates`. Requirements are in `specs/decisioning-decision-pipeline/spec.md`. Every decision below was settled in the #18 grill.

## Goals / Non-Goals

**Goals:**

- Every submitted application gets one automated, immutable, reproducible decision, and the case moves through `DecisionMade`.
- F1 prime is approved at 742 (A). F6 sanctions is declined by knockout, not scored, and escalated through `ScreeningMatchFound`. An outage refers.

**Non-Goals:**

- Rules editor, maker-checker, effective dates, test harness, external engine, human review, kill switch.
- Warning and pricing-adjustment rule types.
- An HTTP endpoint for the decision.
- Retention of personal data in the record.

## Decisions

Grill answers (#18), each with its reason:

1. **Employment months = income verification's `monthsOfHistory`**, and `SYN-F1-PRIME` now has 72 months instead of 24. No other source of employment exists, and 72 gives the PRD's 742 (A), matching the scorecard spec's F1 facts. Unverified income scores 0 employment months.
2. **Unverified income refers.** It sets the `income_verified` rule to fail (the "missing data" trigger of `LND-DEC-006`). Debt-to-income then uses declared income.
3. **Outcome order:** a failed knockout declines; otherwise any referral trigger refers; otherwise the band decides (700 or above approves, 600–699 refers, below 600 declines). Under the prototype's order, where the band declines first, the income-mismatch persona (580) and F2's thin file would be declined.
4. **Existing default** means a bureau worst delinquency of 90 days or more (rule set parameter `defaultDelinquencyDays: 90`). No bureau hit means no default.
5. **Fraud or identity flag:** a medium or high fraud risk, or a failed KYC check, fails the `fraud_identity` referral rule. Neither is a knockout.
6. **Outages:** the application is not scored when any check is unavailable. Knockouts whose data arrived still run: age always runs, sanctions needs AML, and default needs the bureau. A failed knockout declines. Otherwise the application is referred, with one `PROVIDER_UNAVAILABLE` trigger per category, whose detail is `<category>: <reason>`. Rules whose data is missing are `not_evaluated`.
7. **Snapshot:** the record stores the facts and the normalised provider results (see "Decision record"). It stores neither the display name nor the birth date: age and the as-of date stand in for the birth date. Retention waits for `LND-CMP-004`.
8. **Rule set storage:** a `rule_sets` table (tenant, product code, version, `parameters` jsonb), seeded by `db:seed` with `PL` version 1 for the demo tenant. The rule logic stays in code. The latest version for the product code is used. When none exists, the application is referred with `NO_RULE_SET`, unscored, and no rule results are stored.
9. **Product automation:** when the pinned product version's `automation` is not `live` and no knockout declined, the outcome is `referred` with trigger `AUTOMATION_NOT_LIVE`. `rules_outcome` keeps what the rules and bands gave.
10. **Immutability:** a `BEFORE UPDATE OR DELETE` row trigger on `decision_records` raises an exception, and the code has no update path. `UNIQUE (tenant_id, application_id)` allows one automated decision per application. The insert uses `ON CONFLICT DO NOTHING`, and events are published only when a row was inserted.
11. **Read surface:** `DecisionsService.findByApplication(tenantId, applicationId)` is exported from `decisioning/index.ts` and returns null for another tenant. There is no HTTP route; #19 adds the staff view.
12. **`DecisionMade`:**
    - `reasonCodes` for a knockout decline: `['POLICY_REQUIREMENTS_NOT_MET']`.
    - `reasonCodes` for a score decline: the score's negative reason codes, in order.
    - `reasonCodes` for a referral or an approval: `[]`.
    - `recommendedTerms`, only on approval: the score's recommended amount and tenor, with `annualRate` taken from the pinned product version's rate for the grade. Otherwise null.
    - `grade`: null when not scored. It is the score's grade on any scored outcome, including referrals.
13. **`ScreeningMatchFound`:**
    - `screeningResultId` is the decision record id.
    - `listType` is `'sanctions'`, because the AML contract has no list type.
    - New field `matches: readonly { listName: string; summary: string }[]`. No module has published this event yet (ADR-0005 R5).
    - It is published right before `DecisionMade`, after the insert commits (ADR-0005 R2).
14. **Debt-to-income** is the sum of the bureau's active-loan monthly installments divided by verified monthly income, or by declared income when unverified. A no-hit report counts as 0 installments. The new loan's installment is not included, because that needs a core quote. **Age** is whole years from the birth date to the event's `occurredAt` date in UTC.
15. **Scenarios with no persona** ("a score of 650", a debt-to-income of 0.41, a 90-day default, a sanctions match with the bureau down, a score decline) test the pure `evaluate()` with an injected score. They reach it through `app.get(DecisionsService).evaluate(input)`, a one-line exported wrapper, because `openspec/config.yaml` requires capabilities with no HTTP endpoint to test Scenarios against the booted AppModule through exported services.

### Pipeline

`DecisionPipeline` (`decision-pipeline.service.ts`) subscribes to `ApplicationSubmitted` as `decisioning.pipeline` and runs these steps:

1. Return if a record already exists for (tenant, application).
2. Load the pinned product version. If the tenant does not have it, log a `log`-level line holding only the event id, and return. Intake guarantees the version exists. This keeps suites that publish synthetic events for random tenants free of decisions, warnings and errors.
3. Load the latest rule set for (tenant, product code).
4. Call the five clients with `Promise.allSettled` and the applicant reference. A rejection that is not a `ProviderUnavailable` is rethrown, so the bus logs it.
5. Build the facts.
6. Call `evaluate()`.
7. Insert the record.
8. If a row was inserted, publish the events.

In-flight runs are tracked in a `Set`, and `beforeApplicationShutdown` awaits them, so `app.close()` in tests never closes the connection under a running pipeline.

`evaluate({ parameters | null, product: { automation, autoApprovalLimit }, facts, unavailable, score: (facts) => ScoreResult })` is pure. It calls `score` only when a rule set exists, every check is available and no knockout failed. It returns rule results, triggers, the rules outcome, the outcome, the score result or null, and the borrower reason codes.

### Rules (rule set v1 parameters)

`{ "minAge": 21, "maxAge": 65, "defaultDelinquencyDays": 90, "maxDebtToIncome": "0.40", "maxIncomeMismatch": "0.15", "approveFrom": 700, "declineBelow": 600 }`. Ratios are decimal strings, compared as `Decimal` (ADR-0003 R2). The same holds for money and ratios inside the jsonb snapshot (`facts`, `checks`): exact decimal strings, never JSON numbers, so the snapshot keeps ADR-0003 R2's intent. Relational money columns stay `numeric`.

| id                    | kind     | fails when                                                 | trigger code          |
| --------------------- | -------- | ---------------------------------------------------------- | --------------------- |
| `age`                 | knockout | age < minAge or > maxAge                                   | —                     |
| `sanctions`           | knockout | AML outcome `match`                                        | —                     |
| `default`             | knockout | bureau hit with worst delinquency ≥ defaultDelinquencyDays | —                     |
| `debt_to_income`      | referral | debt-to-income > maxDebtToIncome                           | `DEBT_TO_INCOME`      |
| `income_verified`     | referral | income `unverified`                                        | `INCOME_NOT_VERIFIED` |
| `income_mismatch`     | referral | \|declared − verified\| / declared > maxIncomeMismatch     | `INCOME_MISMATCH`     |
| `bureau_file`         | referral | bureau no-hit, or hit with no score                        | `THIN_FILE`           |
| `fraud_identity`      | referral | fraud risk medium or high, or KYC `fail`                   | `FRAUD_OR_IDENTITY`   |
| `auto_approval_limit` | referral | amount > product `autoApprovalLimit`                       | `AMOUNT_ABOVE_LIMIT`  |

Each rule result is `{ id, kind, result: 'pass' | 'fail' | 'not_evaluated', value }`. The `value` is staff text such as `31 years`, `Match: OFAC SDN (simulated)` or `5.7%`. `income_mismatch` is `not_evaluated` when income is unverified. The triggers that come from no rule are `SCORE_IN_REFERRAL_BAND`, `PROVIDER_UNAVAILABLE`, `AUTOMATION_NOT_LIVE` and `NO_RULE_SET`. Each trigger is `{ code, detail }`.

The bureau file is `full` when the hit has a score, `thin` when the hit has no score, and `none` on a no-hit.

### Tables

`rule_sets`:

- columns: `id` uuid PK, `tenant_id` uuid, `product_code` text, `version` int, `parameters` jsonb, `created_at`;
- `UNIQUE (tenant_id, product_code, version)`, `CHECK (version >= 1)`.

`decision_records`:

- `id` uuid PK, `tenant_id` uuid, `application_id` uuid;
- `product_code` text, `product_version` int;
- `rule_set_version` int null, `model_version` text null;
- `outcome` text and `rules_outcome` text null, each checked to be `approved`, `referred` or `declined`;
- `score` int null, `grade` text null, `probability_of_default` numeric(6,3) null;
- jsonb columns `facts`, `checks`, `rule_results`, `triggers`, `score_reasons`, `borrower_reason_codes`;
- `decided_at` timestamptz default now();
- `UNIQUE (tenant_id, application_id)`;
- the immutability trigger `decision_records_immutable`.

There are no foreign keys: modules don't share tables, and test suites delete their own tenants' rows. One generated migration `CreateDecisioning` adds both tables, and hand-written SQL in it adds the trigger function and trigger. The `down` drops them.

### Decision record

- `facts`: `{ asOf, ageYears, amount, tenorMonths, declaredMonthlyIncome, verifiedMonthlyIncome, employmentMonths, bureauFile, bureauScore, monthlyInstallments, worstDelinquencyDays, debtToIncome, incomeMismatch, amlMatchLists, fraudRisk, kycOutcome }`. Money and ratios are decimal strings, and a fact whose check was unavailable is null.
- `checks`: one entry per category. An entry is `{ status: 'ok', providerMode, result }`, where `result` is the provider result with Decimals as strings, or `{ status: 'unavailable', reason }`.

The provider modes asked for by `LND-IH-008` are each entry's `providerMode`. The entity maps `probability_of_default` with `numericTransformer`.

### Files

| File                                                         | Holds                                                                                                 |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `apps/api/src/decisioning/decision.entity.ts`                | `RuleSet` and `DecisionRecord` entities, the outcome union                                            |
| `apps/api/src/decisioning/evaluate.ts`                       | `RuleSetParameters`, `Facts`, `evaluate()`, the rule and trigger codes, `POLICY_REQUIREMENTS_NOT_MET` |
| `apps/api/src/decisioning/decision-pipeline.service.ts`      | Subscription, gathering, facts, insert, publish                                                       |
| `apps/api/src/decisioning/decisions.service.ts`              | `findByApplication(tenantId, applicationId)`, `evaluate(input)` (delegates to `evaluate.ts`)          |
| `apps/api/src/decisioning/decisioning.module.ts`, `index.ts` | Module (imports `IntegrationHubModule`, `AiScoringModule`, `ProductsModule`) and public surface       |
| `apps/api/src/common/events.ts`                              | `ScreeningMatchFound.matches`                                                                         |
| `apps/api/src/integration-hub/simulated/personas.ts`         | `SYN-F1-PRIME` income `monthsOfHistory: 72`                                                           |
| `apps/api/src/db/seed.ts`                                    | `PL` rule set v1 for the demo tenant                                                                  |

## Rejected

- **Rule set as a code constant:** less code, but it puts bank policy in code, against ADR-0002 R2.
- **Prototype outcome order (the decline band before triggers):** it would decline the income-mismatch persona and thin files that `LND-DEC-006` says to refer.
- **Accepting 732 (B) for F1:** it contradicts the PRD and the issue's acceptance criteria.
- **Adding employment months to intake:** out of scope, and it changes a shipped payload.
- **Deciding on declared income when it is unverified:** it auto-approves income nobody checked.
- **Referring on any outage without running knockouts:** it would refer a known sanctions match.
- **References-only snapshot:** it cannot reproduce a decision once provider data changes (`LND-NFR-011`).
- **A HTTP endpoint now:** no consumer yet; #19 and #24 add theirs.
- **A separate screening-results table:** the decision record already holds the AML result, so its id serves as `screeningResultId`.
- **A new grey-zone persona:** the pure evaluator covers the 650 case without growing the simulator.
- **Ignoring product automation:** a product set to `off` would still be auto-approved.

## Risks / Trade-offs

- In-flight decisions are awaited only on `app.close()`: `main.ts` does not call `enableShutdownHooks()`, so a SIGTERM during a decision loses it and the case stays Submitted. → Within the loss ADR-0005 accepts; the outbox or sweeper closes it.
- A rule set whose parameters are missing or mistyped is treated as no rule set (`NO_RULE_SET`, referred, unscored), so a bad configuration never skips a rule.
- A crash between submission and decision leaves the application undecided (ADR-0005, at most once). → Same upgrade path.
- An outage referral is never retried. → A human reviews it. Automatic re-decisioning is a later change, and it must relax the one-record-per-application constraint.
- The record holds personal data (age, income, employer, bureau loans, AML matches) with no retention rule yet. → Display name and birth date are left out, and `LND-CMP-004` will define retention. A retention job must drop or replace the immutability trigger in a new migration.
- Synthetic rule parameters. → They live in tenant configuration, so a bank's values replace them without a code change.
- Age in UTC can be off by one day around midnight in Manila. → Tenant time zones come with tenant configuration.

## Migration Plan

Apply `CreateDecisioning`, then `db:seed` for the rule set. Rollback: revert `CreateDecisioning`. Applications submitted in between stay decided, because the records go with the table.
