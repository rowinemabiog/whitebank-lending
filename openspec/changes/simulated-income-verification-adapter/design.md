## Context

`apps/api/src/integration-hub/credit-bureau/` is the reference category (#9, `docs/integration-hub.md`): contract + `reportProblems`, simulator over `simulated/personas.ts`, guard (`withTimeout` + contract check), provider array (`resolveMode`, `timeoutMs`), conformance function. This change copies it for income and employment verification. Nothing new is shared; `provider-mode.ts` and `provider-unavailable.ts` are reused as they are.

## Goals / Non-Goals

**Goals:** an `IncomeVerificationClient` other modules inject; a persona-driven simulator covering F1 prime, mismatch, no record, outage, timeout, malformed; the mode and timeout rules; a conformance suite.

**Non-Goals:** the mismatch trigger (#18), salary credits from core, OCR, statement analysis, sandbox or live providers, anything in `out of scope` of the proposal.

## Approach

### Contract (`income-verification/income-verification.ts`)

```ts
export interface IncomeInquiry {
  applicantRef: string; // synthetic SYN-… until intake brings identity fields
  declaredMonthlyIncome: Decimal;
}
export type IncomeSource = 'payroll' | 'employer' | 'government-record';
export type IncomeVerification =
  | { outcome: 'unverified'; providerMode: ProviderMode }
  | {
      outcome: 'verified';
      providerMode: ProviderMode;
      verifiedMonthlyIncome: Decimal;
      source: IncomeSource;
      employer: string;
      monthsOfHistory: number;
    };
export abstract class IncomeVerificationClient {
  abstract verify(inquiry: IncomeInquiry): Promise<IncomeVerification>;
}
```

`reportProblems(value)` names each break: providerMode missing or unknown; outcome neither verified nor unverified; for verified, `verifiedMonthlyIncome` not a `Decimal` above 0 with at most 2 decimals, `source` not in the enum, `employer` not a non-empty string, `monthsOfHistory` not a whole number of at least 1. `isIncomeVerification` = no problems.

**Why** `Decimal` objects, not the issue's "Decimal string": the bureau's `ActiveLoan` carries `Decimal`, and ADR-0003 R2 keeps money as `Decimal` inside the API; strings are only the JSON form.

### Personas (`simulated/personas.ts`)

```ts
export interface IncomeBehaviour {
  delayMs?: number;
  fail?: 'outage' | 'timeout' | 'malformed';
  record?: {
    ratioOfDeclared: string;
    source: IncomeSource;
    employer: string;
    monthsOfHistory: number;
  };
}
```

`Persona` gains `income?: IncomeBehaviour`.

| Ref                                            | Income block                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `SYN-F1-PRIME`                                 | `{ delayMs: 120, record: { ratioOfDeclared: '1', source: 'payroll', employer: 'Lumen Health Systems', monthsOfHistory: 24 } }` |
| `SYN-INCOME-MISMATCH` (new)                    | `{ record: { ratioOfDeclared: '0.75', source: 'employer', employer: 'Meridian Logistics Inc.', monthsOfHistory: 18 } }`        |
| `SYN-NO-INCOME-RECORD` (new)                   | none                                                                                                                           |
| `SYN-OUTAGE` / `SYN-TIMEOUT` / `SYN-MALFORMED` | `{ fail: 'outage' }` / `{ fail: 'timeout' }` / `{ fail: 'malformed' }`                                                         |

Employer names are the prototype's fictional ones (PRD 9.5).

### Simulator (`simulated-income-verification.ts`)

No income block → `{ outcome: 'unverified', providerMode: 'simulated' }`. Otherwise sleep `delayMs`, then on `fail`: outage throws `ProviderUnavailable('income-verification', 'outage')`, timeout returns a never-settling promise, malformed returns `{ outcome: 'verified', providerMode: 'simulated', verifiedMonthlyIncome: 78000, source: 'bank' }`. Else verified with `declaredMonthlyIncome.times(ratioOfDeclared).toDecimalPlaces(2, Decimal.ROUND_DOWN)`.

### Guard, providers, module

`GuardedIncomeVerification` = `withTimeout(() => inner.verify(i), ms, 'income-verification')` + `isIncomeVerification`, else `ProviderUnavailable('income-verification', 'malformed')`. `incomeVerificationProviders` reads `INCOME_VERIFICATION_MODE` and `INCOME_VERIFICATION_TIMEOUT_MS`, throws `INCOME_VERIFICATION_MODE: no <mode> income verification provider yet` for non-simulated. One spread and one export line in `integration-hub.module.ts`.

### Conformance (`income-verification.conformance.ts`)

`runIncomeVerificationConformance(client, { verified, unverified }, expectedMode)` calls each subject with declared income `50000.00`, collects `reportProblems`, a wrong mode label, and a wrong outcome. It does not compare verified with declared. Exported from `index.ts` with `IncomeConformanceSubjects`.

## Decisions

- **Wave 1 source is this adapter only.** Why: core salary credits need the behavioural-data interface (PRD 9.3), which does not exist yet; #18 needs one figure.
- **Contract as above, money as `Decimal`, `monthsOfHistory` ≥ 1.** Why: matches the bureau and ADR-0003; a verified figure with no history is not a verification.
- **Mismatch = declared × 0.75, rounded down.** Why: always more than 15% below for any declared amount of at least 0.02, deterministic. Declared income must be above 0 (intake validates); the contract comment says so.
- **Personas as in the table; unknown and `SYN-NO-INCOME-RECORD` both unverified; failure personas shared across categories.** Why: unverified is the category's neutral answer, like the bureau's no-hit; one outage persona fails everything it touches.
- **No bureau file for `SYN-INCOME-MISMATCH`.** Why: adding a bureau hit changes the `integration-hub-credit-bureau` capability ("every other reference returns a no-hit"); #18 adds it if its tests need one.
- **All 5 startup Scenarios copied from the bureau.** Why: `LND-IH-008` is per adapter; keeps this spec self-contained at ~3 lines per test.
- **Conformance subjects `{ verified, unverified }` at declared 50000.00, no verified == declared check; broken fixture returns income as a JS number, no `providerMode`, source `'bank'`.** Why: sandbox and live test subjects will not echo the declared figure.

## Rejected

- **Core salary credits as a second source for existing customers.** Not built in core-banking yet; out of Wave 1.
- **Decimal string in the result.** Strings are the JSON form only (ADR-0003); the bureau uses `Decimal`.
- **A fixed verified figure for the mismatch persona (e.g. 64000.00).** Stops being "more than 15% below" for small declared figures.
- **Dropping the unknown-mode Scenario as shared-code coverage.** Saves 3 lines, loses a per-adapter guarantee.
- **Computing the mismatch flag in the adapter.** It is a decision rule (`LND-DEC-006`, #18), not provider data.

## Risks / Trade-offs

- [#12 and #14 also edit `personas.ts` and `integration-hub.module.ts`] → each adds its own block and line; pre-merge rebase keeps both.
- [The production-mode Scenario sets every earlier category's mode] → a category merged later adds its own variable to that test, as this change does for the bureau's.
