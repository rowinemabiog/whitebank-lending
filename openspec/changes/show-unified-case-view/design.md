# Design

## Context

- **Workflow (#15)** owns `cases` and `case_activity`. Today `GET /v1/cases/{id}` returns the case and its activity, oldest first (`CasesController.get`). Roles are `branch`, `officer` and `approver`, plus `compliance` read-only through ADR-0006 R4.
- **Intake (#16, #17)** exports `IntakeService.get(tenantId, id)`, which returns the `ApplicationRecord` with its consents and the core link (`coreCustomerId`).
- **Decisioning (#18)** exports `DecisionsService.findByApplication(tenantId, applicationId)`, which returns the immutable `DecisionRecord`: facts, checks with `providerMode`, rule results, triggers, score reasons with `staffText` and `borrowerText`, and borrower reason codes. The recommended terms travel only on `DecisionMade` and are not stored.
- **Demo seed:** it inserts five raw `cases` rows with fake application ids, so no seeded case has an application or a decision.

Requirements are in `specs/workflow-case-view/spec.md` and the `decisioning-decision-pipeline` delta. Every decision below was settled in the #19 grill.

## Goals / Non-Goals

**Goals:**

- One read-only endpoint and screen with the application, decision, checks with provider mode, and history.
- The F1 case shows 742 (A), every rule passed and simulated badges. The F6 case shows the knockout and "Not scored", with no actions.

**Non-Goals:** everything under the proposal's Out of scope.

## Decisions

1. **Recommended terms are stored in the decision record** as three nullable relational columns: `recommended_amount numeric(18,2)`, `recommended_tenor_months int` and `recommended_annual_rate numeric(9,6)`. The precision matches `loan_product_rates.annual_rate`. The money and rate columns are `Decimal` in TypeScript through `numericTransformer` (ADR-0003 R2), so the record does not use jsonb with decimal strings: the #18 design allows strings only inside the `facts` and `checks` snapshots, and #11 rejected JSON for rates. A CHECK keeps the three all null or all set. The pipeline writes the same `LoanTerms` it puts on `DecisionMade`. They are null unless approved, and existing rows stay null. The DTO returns `amount` through `formatMoney` and `annualRate` through `formatRateKeepingPrecision`, as the products API does. Why: the terms are part of the decision, and a reproducible record should hold what was recommended.
2. **The application subset** is `customerRef`, `declaredMonthlyIncome` (string), `coreCustomerId` (null means "New to bank") and `consents` (`type`, `termsVersion`, `recordedAt`). `application` is null when `IntakeService.get` returns null. Birth date, full name and disbursement account are never mapped into the DTO. Why: the screen needs nothing more, and those fields are personal data (PRD 9.5, Data Privacy Act).
3. **Checks are rows with a result summary built from the facts.** Workflow maps `record.checks` and `record.facts` to one row per category in `CHECK_CATEGORIES` order: `{ category, providerMode | null, result | null, unavailableReason | null }`. Results:

   | Category              | Result                                                     |
   | --------------------- | ---------------------------------------------------------- |
   | `credit-bureau`       | `Full file · score <bureauScore>`, `Thin file` or `No hit` |
   | `kyc`                 | `Pass` or `Fail`                                           |
   | `aml`                 | `Clear` or `Match: <list names, comma separated>`          |
   | `fraud`               | `Low risk`, `Medium risk` or `High risk`                   |
   | `income-verification` | `Verified` or `Not verified`                               |

   For an unavailable check, `providerMode` and `result` are null and `unavailableReason` is the stored reason. The raw provider payloads are not exposed. Why: they are untyped (`object`) in the record, and the screen needs one line each.

4. **Rules are returned as stored** (`id`, `kind`, `result`, `value`), and the staff page maps `id` to a label:

   | `id`                  | Label                            |
   | --------------------- | -------------------------------- |
   | `age`                 | Applicant age within policy      |
   | `sanctions`           | No sanctions match               |
   | `default`             | No existing default              |
   | `debt_to_income`      | Debt-to-income within limit      |
   | `income_verified`     | Income verified                  |
   | `income_mismatch`     | Declared income matches verified |
   | `bureau_file`         | Bureau file sufficient to score  |
   | `fraud_identity`      | Fraud and identity checks clear  |
   | `auto_approval_limit` | Within auto-approval limit       |

   The labels carry no parameter values, which can change per rule set version; `value` shows the actual value. `id` is an enum in `openapi.json`, so the generated type makes the map exhaustive.

5. **Score reasons drop `borrowerText`.** The DTO has `code`, `direction` and `staffText`. Triggers are `{ code, detail }`. `probabilityOfDefault` is a decimal string.
6. **"Simulated" and "Sandbox" badges go on each check row only** when `providerMode` is not `live`. There is no page banner and no badge on the CIF. Why: the core detail card, which would show prefilled core data, is out of scope.
7. **Demo data comes from the real pipeline.** `seedDemoData` keeps its raw SQL for tenant, staff, product, rates, rule set and cases One, Two and Five, then calls `seedDecidedCases()`:
   - It deletes the old raw rows with the fixed application ids `…c003` and `…c004`, if present (activity cascades), so databases seeded before this change converge.
   - It boots `NestFactory.createApplicationContext` on a small module: `TypeOrmModule.forRoot(db.options)`, `EventsModule`, `IntakeModule`, `DecisioningModule` and `WorkflowModule`. It does not use `AppModule`, because that always connects to `DATABASE_URL`, while `seedDemoData(db)` may be given another database (the `platform-staff-identity` test seeds a throwaway one).
   - For each persona whose `customer_ref` has no application in the tenant yet, it calls `IntakeService.submit`:
     - Three: `SYN-F1-PRIME`, `cif: 'SYN-F1-PRIME'`, `fullName: 'Synthetic Applicant Three'`, born 31 years before today, `PL`, 150000.00 over 24 months, income 78000.00, account `SYN-ACCT-F1-0001`, `mobile`.
     - Four: `SYN-F6-SANCTIONS`, no CIF, `fullName: 'Synthetic Applicant Four'`, born 52 years before today, `PL`, 50000.00 over 12 months, income 45000.00, account `SYN-ACCT-F6-0001`, `web`.

     Both get the three consents at terms version `v1`.

   - It polls `cases` for up to 10 s until each submitted case reaches its stage (`offer` or `declined`), then calls `app.close()`. Why poll: the bus delivers on `setImmediate`, and the case moves only after `DecisionMade`, so closing straight away could drop it.

   It is still refused in production, through `seedDemoData`'s existing guard. Why this way: the records are genuine pipeline output, so they never drift from the adapters. Raw SQL would mean about 150 lines of copied JSON.

8. **Workflow composes the view.** `CasesService.get` keeps returning the case and its activity. The controller's `get` loads the application and the decision in parallel through `IntakeService.get(tenantId, c.applicationId)` and `DecisionsService.findByApplication(tenantId, c.applicationId)`, both tenant-scoped. `WorkflowModule` imports `IntakeModule` and `DecisioningModule` from their `index.ts`. Neither imports workflow, so there is no cycle.
9. **Staff route `/case/[id]`** lives in `app/(shell)/case/[id]/page.tsx` and `loading.tsx`. A static segment beats the `[route]/[...rest]` catch-all. `requireRoute('apps')` gives the roles and the redirect (the prototype's `DETAIL_PARENT.case = 'apps'`). An API 404 or a malformed id calls `notFound()`. The breadcrumb is "Applications / <application id>". On All applications, the applicant name links to `/case/<id>`.
10. **Stage strip** uses the prototype `STAGES`: Submitted, Checks, Review, Approval, Offer, Documentation, Booking, Disbursed. The current index comes from the stage: `submitted` 0, `review` 2, `offer` 4, `documentation` 5, `booking` and `pending_checker` 6, `disbursed` 7. Earlier steps are done, and `disbursed` is current on the last one. For `declined`, the strip is Submitted ✓ · Checks ✓ · Decision ✓ · **Declined** (stop).
11. **Banner:**
    - Approved: "**Auto-approved.** Score 742 (A) in the auto-approve band, all policy rules passed."
    - Referred: "**Referred to human review.**" followed by the trigger details joined with "; ".
    - Declined with a failed knockout: "**Auto-declined.** <failed knockout labels> failed. Borrower sees a plain-language decline without scores."
    - Declined by score: "**Auto-declined.** Score <n> (<g>) is below the referral band."
    - No decision: no banner.
12. **Decision summary card:**
    - Scored: the score, a grade chip, probability of default as a percentage (`0.018` shows as `1.8%`; it is a ratio, not money), the model, "Rule set PL v1", reason chips (+ or −, staff text), and "Recommended: ₱150,000 over 24 months at 14.40% a year" when there are terms.
    - Knockout decline: "Not scored: a policy knockout ended the pipeline before scoring."
    - Unscored referral: "Not scored." followed by the trigger details.
    - No decision: "Not decided yet. The decision runs when the application is submitted."

    The rules and checks cards are hidden when there is no decision. The checks table has the columns Check, Mode and Result. Unavailable shows as `Unavailable (<reason>)`.

13. **The activity card lists newest first.** The page reverses the API's oldest-first list. Each entry shows actor · action, then the time in Asia/Manila. The API order is unchanged.
14. **Header facts:** the product name · amount over N months, channel, "Submitted <time>", the CIF in mono or "New to bank" (only when there is an application), "Config PL v1", and the stage pill. There is no actions card, so no buttons appear.
15. **The seeded order changes.** Three and Four are submitted at seed time, so they are now the newest seeded cases. The existing API test `All list returns every case` compares a fixed name order; it changes to assert the five names and stages and that `submittedAt` is non-increasing. The Scenario text already says only "newest submission first".

## Rejected

- **Terms as a jsonb column with decimal strings:** this breaks ADR-0003 R2 for a first-class column.
- **Workflow copies the terms from `DecisionMade` onto the case:** workflow would hold decision data, and older decisions would still have no terms.
- **Recompute the terms on read:** this duplicates the pipeline's pricing logic on the read path.
- **Expose the raw provider payloads:** they are untyped in OpenAPI, can carry more personal data than the screen needs, and would push adapter knowledge into the staff app.
- **Rule labels from the API:** labels are presentation, and the enum id already makes them type-safe in the staff app.
- **A page-wide "Simulated" banner, or a badge on the CIF:** the issue asks for checks with provider mode, and the core card is out of scope.
- **Precomputed decision rows in the seed:** about 150 lines of copied JSON that drift from the adapters.
- **New seeded cases Six and Seven:** this breaks the "five seeded cases" Scenarios of `workflow-case-tracking`.
- **Activity oldest first on the page:** the prototype lists newest first. The API keeps oldest first, as its spec says.
- **The score-band scale bar:** it needs the rule set parameters on the read path for a decorative element.

## Risks / Trade-offs

- [The seed now boots a Nest context with intake, decisioning and workflow, which is slower and needs the same env as the API] → Both callers already have that env: the API test global setup runs in the jest env, and the Playwright API server sets `IDENTITY_MODE`. Provider modes default to `simulated` outside production.
- [The pipeline or workflow fails, so the poll times out] → The seed throws with the persona label and the stage it reached, without personal data, and the setup fails loudly.
- [A dev database seeded before this change has old raw Three and Four rows] → The seed deletes the fixed-id rows before submitting.
- [Old decision records have no terms] → Only seeded or test data exists before this change, and the screen shows no terms line when they are null.

## Migration Plan

One generated migration, `AddDecisionRecommendedTerms`, adds the three nullable columns and the `CHK_decision_records_recommended_terms` all-or-none check to `decision_records`. `ALTER TABLE … ADD COLUMN` and `ADD CONSTRAINT` do not fire the row-level immutability trigger. Rollback drops them.
