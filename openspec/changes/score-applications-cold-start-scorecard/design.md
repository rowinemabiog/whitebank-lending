# Design

## Context

No `ai-scoring` module exists yet. Decisioning (#18) will call it in F1 step 03 after the policy rules pass, and it bands the score: approve at 700 or above, decline below 600. The bureau adapter (#9) returns a score from 300 to 850, or `null` for a thin file. The staff prototype fixes the score scale (450–820), the grade cut-offs (`gradeOf`), a PD formula (`pdOf`) and the case data (F1 742 A; a thin file at 612 C with ₱200k → ₱100k recommended). The PRD has no calibration. Every number below is synthetic and needs credit-risk sign-off before live use.

## Goals / Non-Goals

**Goals:**

- One exported, deterministic `ScoringService.score(input)` that `decisioning` can call.
- A transparent points scorecard whose reasons come straight from the points.
- The F1 prime facts score 742 (A).

**Non-Goals:** model registry, shadow mode, monitoring, fairness, behavioural data, employment type, an HTTP endpoint, persistence. See the proposal's "Out of scope".

## Decisions

### Files

```
apps/api/src/ai-scoring/
  index.ts                  # public surface: AiScoringModule, ScoringService, ScoringInputInvalid, types
  ai-scoring.module.ts      # providers + exports: [ScoringService]
  scoring.service.ts        # ScoringService (validates, then scores), ScoringInputInvalid
  cold-start-scorecard.ts   # ScoringInput, ScoreResult, ReasonCode; points table, reasons, grade, PD, terms (pure)
apps/api/test/ai-scoring-cold-start-scorecard.e2e-spec.ts
```

`app.module.ts` imports `AiScoringModule`. The boundary lint already treats any `src/*` folder as a module, so no config changes.

### Contract

```ts
interface ScoringInput {
  bureauScore: number | null; // whole number 300–850; null unless bureauFile is 'full'
  bureauFile: 'full' | 'thin' | 'none';
  debtToIncome: Decimal; // ratio, >= 0
  requestedAmount: Decimal; // > 0, at most 2 decimals
  tenorMonths: number; // whole number >= 1
  employmentMonths: number; // whole number >= 0
}
interface ScoreResult {
  score: number; // 450–820
  grade: 'A' | 'B' | 'C' | 'D' | 'E';
  probabilityOfDefault: Decimal; // fraction, 3 decimals
  recommended: { amount: Decimal; tenorMonths: number } | null;
  reasons: {
    code: ReasonCode;
    direction: 'positive' | 'negative';
    staffText: string;
    borrowerText: string;
  }[];
  modelVersion: 'cold-start-v1';
}
```

Facts are plain values, not a `CreditReport`, so the scorer has no dependency on integration-hub. Decisioning maps a report to them: `hit` with a score → `full`; `hit` with no score → `thin`; `no-hit` → `none`. It also computes debt-to-income.

### Validation: `ScoringInputInvalid`

`score()` first checks that every field is present, in the contract's order, then checks values (`bureauFile` before `bureauScore`, because the score rule depends on the file depth), and throws `new ScoringInputInvalid(field, message)` at the first one that fails. The message starts with the field name, e.g. `debtToIncome is required` or `bureauScore must be null unless bureauFile is full`. `field` is a public property. It extends `Error`, not an `HttpException`: there is no endpoint, and a caller bug should surface as a 500 if one ever leaks to HTTP. A hand-written check is enough for six fields; class-validator is for request DTOs.

### Points table (synthetic, `cold-start-scorecard.ts`)

Each score starts at a base of 620, and each fact adds its band's points. The total is clamped to 450–820.

| Fact             | Bands → points (reason code when ≠ 0)                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| bureau `full`    | `round((bureauScore − 650) × 0.4)`: > 0 `STRONG_CREDIT_RECORD`, < 0 `WEAK_CREDIT_RECORD`                   |
| bureau `thin`    | −60 `LIMITED_CREDIT_HISTORY`                                                                               |
| bureau `none`    | −80 `NO_CREDIT_HISTORY`                                                                                    |
| debtToIncome     | < 0.20 +40, < 0.30 +20 (`LOW_DEBT_TO_INCOME`); < 0.40 0; < 0.50 −40, otherwise −80 (`HIGH_DEBT_TO_INCOME`) |
| tenorMonths      | ≤ 12 +10 (`SHORT_TENOR`); ≤ 24 0; ≤ 36 −10, otherwise −20 (`LONG_TENOR`)                                   |
| employmentMonths | ≥ 60 +30, ≥ 24 +20 (`STABLE_EMPLOYMENT`); ≥ 12 0; otherwise −20 (`SHORT_EMPLOYMENT`)                       |

`(s − 650) × 0.4` never ends in .5 for a whole-number `s`, so the rounding mode does not matter. Debt-to-income is compared as a `Decimal`.

Checks: F1 620 + 52 + 40 + 0 + 30 = **742 A**. Thin 620 − 60 + 40 − 10 + 20 = **610 C**. Worst case 620 − 140 − 80 − 20 − 20 = 360 → **450 E**. The best case is 780, so the top of the scale is never reached until the table is recalibrated.

### Grade, PD, terms

- **Grade:** the prototype's `gradeOf`: A ≥ 740, B ≥ 700, C ≥ 600, D ≥ 560, otherwise E.
- **PD:** the prototype's `pdOf` as a fraction: `Decimal(900 − score).div(9).toDecimalPlaces(0).div(1000)`, floored at `0.006`. 742 gives `0.018`. The prototype's case shows 1.6 %, but that is a hard-coded value that contradicts its own formula; we follow the formula.
- **Recommended:** `requestedAmount × {A: 1, B: 0.8, C: 0.5}[grade]`, rounded down to a whole ₱1,000 (`div(1000).floor().mul(1000)`). The tenor is the requested tenor. D and E give `null`, and so does an amount that rounds down to zero (a request under ₱1,000 to ₱2,000, depending on grade), so a zero amount never reads as an offer. Rounding down keeps the amount at or below the request.

### Reasons

Facts with non-zero points are ranked by absolute points. Ties keep a fixed order: bureau, debt-to-income, employment, tenor. The first three become reasons. Each code has one catalogue entry:

- `direction` comes from the sign of the points.
- `staffText` may include the value (debt-to-income shows one decimal, rounded down, so it never shows a value past the band's cut-off): "Bureau score 780", "Thin bureau file: too little history to score", "Debt-to-income 15%", "Employed 72 months", "Tenor 48 months".
- `borrowerText` is fixed plain language with no field name, code or digit: "Strong record of repaying credit", "Limited credit history", "Existing debt payments are low compared with income", and so on.

## Decisions (grill, 2026-11-28)

1. **Inputs:** six plain facts (`bureauScore`, `bureauFile`, `debtToIncome`, `requestedAmount`, `tenorMonths`, `employmentMonths`), not a `CreditReport`. Why: the scorer stays independent of integration-hub, and decisioning owns the mapping and the debt-to-income computation.
2. **Calibration:** synthetic expert points, the prototype's grade cut-offs and PD formula, and clamping to 450–820, all marked as needing credit-risk sign-off. Why: the PRD has no calibration, and cold-start must not need loan history.
3. **Interface:** a synchronous service only, with no endpoint, table or event. Invalid input throws `ScoringInputInvalid`, which names the field. Why: decisioning stores the decision record; nothing here is tenant data.
4. **PD:** a `Decimal` fraction with 3 decimals, from the prototype formula. Why: ADR-0003 R2 makes rates `Decimal`, and the formula is the prototype's own rule.
5. **Latency (`LND-AIS-001`, 2 s p95):** no scenario. Why: scoring is pure and in-memory; it becomes testable when a model does I/O.
6. **Points table** as above. Why: the F1 facts land exactly on 742 A, and the thin file lands on C with the same ₱100k recommendation as the prototype.
7. **Fact sets:** F1 = 780 / full / 0.15 / ₱150,000 / 24 months / 72 months employed; thin file = none / thin / 0.11 / ₱200,000 / 36 months / 36 months employed. Why: both mirror the prototype cases.
8. **Reasons:** ranked by absolute points with a fixed tie order, positive and negative, up to three. Staff text may carry values; borrower text is fixed and free of field names, codes and digits. Why: reasons come straight from the contributions (`LND-AIS-003`), and the borrower text is safe to show.
9. **Recommended terms:** A 100 %, B 80 %, C 50 %, rounded down to ₱1,000; tenor as requested; D and E give `null`, and so does an amount that rounds down to zero (a request under ₱1,000 to ₱2,000, depending on grade), so a zero amount never reads as an offer. Why: the prototype's B and thin-file C cases match, and the amount never exceeds the request.

## Rejected

- **Taking a `CreditReport` as input.** It couples ai-scoring to integration-hub types and still leaves debt-to-income to compute somewhere.
- **Matching the prototype's 612 and 1.6 % exactly.** It would need fudged points, and the 1.6 % contradicts the prototype's own `pdOf`.
- **Employment type (self-employed penalty).** No acceptance criterion needs it; add it when a product does.
- **Recommending 0.00 for D and E.** An amount of zero reads as a real offer; `null` says that no terms are recommended.
- **class-validator for the input.** It is built for HTTP DTOs, and these are in-process values, some of them `Decimal`.
- **Grade and PD as tenant configuration.** It is a model calibration, not bank policy; tenant-specific models come with the model registry (`LND-AIS-008`).

## Risks / Trade-offs

- [Synthetic calibration is mistaken for a validated model] → `design.md`, the scorecard source comment and the spec purpose all say it needs credit-risk sign-off; the version `cold-start-v1` names it.
- [The top of the scale (781–820) is unreachable] → acceptable for cold-start; recalibration bumps the model version.
- [Bands change silently] → the F1, thin-file and grade E scenarios pin exact scores.

## Migration Plan

None: a new module with no data. Rollback is a revert.
