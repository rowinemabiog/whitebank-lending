# Proposal

## Why

F1 step 03 needs a score: "Rules pass · score 742 (A) · auto-approve". A new tenant has no loan history to train a model on, so `LND-AIS-004` asks for a cold-start mode: bureau score plus an expert scorecard. The decision pipeline (#18) is blocked until a scoring service exists. This change, issue #13, creates the `ai-scoring` module with that scorecard. It delivers `LND-AIS-001` (score, grade, PD, recommended terms and top reasons), `LND-AIS-003` (staff and borrower-safe reason text) and `LND-AIS-004` (cold-start, no historical data).

## What Changes

- **New `ai-scoring` module** exporting `ScoringService` from its `index.ts` (ADR-0001 R2). `AppModule` imports it.
- **`ScoringService.score(input)`**, synchronous and deterministic. It takes six facts:
  - `bureauScore` (300–850 or none)
  - `bureauFile` (`full`, `thin` or `none`)
  - `debtToIncome` (a `Decimal` ratio)
  - `requestedAmount` (a `Decimal`)
  - `tenorMonths`
  - `employmentMonths`
- **What it returns:**
  - a score on the prototype's 450–820 scale
  - a grade from A to E, using the prototype's cut-offs
  - a probability of default as a `Decimal` fraction
  - recommended amount and tenor, never above the request, or none for grades D and E
  - up to three reason codes, each with a direction, staff text and borrower-safe text
  - model version `cold-start-v1`
- **Synthetic calibration.** The points table, grade cut-offs and PD formula are synthetic expert values, taken from or consistent with the prototype. They are marked as needing credit-risk sign-off before any live use.
- **Invalid input** throws an exported `ScoringInputInvalid` whose message names the field.

## Capabilities

### New Capabilities

- `ai-scoring-cold-start-scorecard`: scoring an application from bureau and application facts with no historical loan data. It returns a score, grade, PD, recommended terms, explainable staff and borrower-safe reasons, and the model version, and rejects missing or invalid input by name.

### Modified Capabilities

None.

## Impact

- **Nest modules:** new `ai-scoring` (`apps/api/src/ai-scoring/`). `app.module.ts` gains one import. No other module changes. Decisioning (#18) will be the first caller.
- **API contract:** no route; `openapi.json` is unchanged.
- **Database:** no table or migration. The score is not stored here; decisioning stores it in its decision record. Nothing is tenant-scoped, so ADR-0002 R1 does not apply and no tenant-isolation Scenario is needed.
- **Dependencies:** none. `Decimal` comes from `src/common/money`.

## Out of scope

- Model registry (`LND-AIS-008`), shadow mode, monitoring, fairness testing and prohibited-feature checks (`LND-AIS-012`).
- Core behavioural data such as balances, inflows and relationship length (`LND-AIS-002`).
- Employment type (salaried or self-employed): only months in current employment are scored.
- Measuring the 2-second p95 of `LND-AIS-001`. Scoring is pure and in-memory, so the requirement is met by construction.
- Deriving the inputs from a credit report or an application. Decisioning (#18) does that.
- An HTTP endpoint for scoring.
