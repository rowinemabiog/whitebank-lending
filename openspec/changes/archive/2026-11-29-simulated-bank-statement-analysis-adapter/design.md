## Context

`apps/api/src/integration-hub/income-verification/` is the nearest sibling of the reference category (`docs/integration-hub.md`): contract + `reportProblems`, a simulator over `simulated/personas.ts`, a guard (`withTimeout` + contract check), a provider array (`resolveMode`, `timeoutMs`) and a conformance function. This change copies it for bank statement analysis. `provider-mode.ts`, `provider-unavailable.ts` and `simulated/simulate.ts` are reused as they are.

The decision pipeline already refers a thin file (`evaluate.ts`, rule `bureau_file`, trigger `THIN_FILE`). F2 step 01 only needs a persona that gets there with a grade C score.

## Goals / Non-Goals

**Goals:** a `StatementAnalysisClient` other modules inject; a persona-driven simulator covering `SYN-F2-THIN`, unknown, outage, timeout and malformed; the mode and timeout rules; a conformance suite; a full `SYN-F2-THIN` application referred for a thin file.

**Non-Goals:** any caller (#57), OCR, real parsing, upload validation, sandbox or live providers.

## Approach

### Contract (`statement-analysis/statement-analysis.ts`)

```ts
export interface StatementFile {
  fileName: string;
  contentType: string;
  content: Buffer;
}
export interface StatementInquiry {
  applicantRef: string; // synthetic SYN-… until intake brings identity fields
  /** At least one; the caller validates the uploads. */
  statements: StatementFile[];
}
export interface RecurringObligation {
  description: string;
  monthlyAmount: Decimal;
}
export type StatementAnalysis =
  | { outcome: 'no-analysis'; providerMode: ProviderMode }
  | {
      outcome: 'analysed';
      providerMode: ProviderMode;
      averageMonthlySalaryCredit: Decimal;
      monthsCovered: number;
      monthsWithSalaryCredit: number;
      recurringObligations: RecurringObligation[];
      averageDailyBalance: Decimal;
      returnedItems: number;
    };
export abstract class StatementAnalysisClient {
  abstract analyse(inquiry: StatementInquiry): Promise<StatementAnalysis>;
}
```

`reportProblems(value)` names each break: providerMode missing or unknown; outcome neither `analysed` nor `no-analysis`; for analysed, `averageMonthlySalaryCredit` not a centavo `Decimal` ≥ 0; `monthsCovered` not a whole number ≥ 1; `monthsWithSalaryCredit` not a whole number from 0 to `monthsCovered`; `recurringObligations` not a list, or an item without a non-empty `description` or with a `monthlyAmount` that is not a centavo `Decimal` > 0; `averageDailyBalance` not a centavo `Decimal`; `returnedItems` not a whole number ≥ 0. `isStatementAnalysis` = no problems.

### Personas (`simulated/personas.ts`)

```ts
statements?: Behaviour<{
  averageMonthlySalaryCredit: string;
  monthsCovered: number;
  monthsWithSalaryCredit: number;
  recurringObligations: { description: string; monthlyAmount: string }[];
  averageDailyBalance: string;
  returnedItems: number;
}>;
```

`SYN-F2-THIN` (new, label `F2 thin bureau file, referred; statements confirm salary`):

| Block        | Value                                                                                                                                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bureau`     | `{ report: { score: null, activeLoans: [{ productType: 'credit-card', outstandingBalance: '42000.00', monthlyInstallment: '6000.00' }], worstDelinquencyDays: 0 } }`                                                                                                         |
| `income`     | `{ result: { ratioOfDeclared: '1', source: 'payroll', employer: 'Brightline BPO Services', monthsOfHistory: 36 } }`                                                                                                                                                          |
| `statements` | `{ delayMs: 150, result: { averageMonthlySalaryCredit: '54800.00', monthsCovered: 3, monthsWithSalaryCredit: 3, recurringObligations: [{ description: 'Credit card payment (synthetic)', monthlyAmount: '6000.00' }], averageDailyBalance: '18450.00', returnedItems: 0 } }` |

No `core`, `kyc`, `aml`, `fraud` blocks: unknown to core (new to bank), and the neutral pass / clear / low risk. `SYN-OUTAGE`, `SYN-TIMEOUT` and `SYN-MALFORMED` each get `statements: { fail: … }`.

**Score check** (cold-start-v1, application aged 27, PL v1, 200000.00 over 36 months, declared 56000.00): 620 base, thin file −60, DTI 6000 / 56000 = 10.7 % → +40, employment 36 months → +20, tenor 36 → −10 = **610, grade C**. Rules: DTI, income verified, mismatch 0 %, fraud low / KYC pass, 200000 ≤ 300000 limit all pass; `bureau_file` fails → `THIN_FILE`; 610 is in 600–699 → `SCORE_IN_REFERRAL_BAND`.

### Simulator (`simulated-statement-analysis.ts`)

`simulate(PERSONAS[ref]?.statements, 'statement-analysis', MALFORMED)`. No result → `{ outcome: 'no-analysis', providerMode: 'simulated' }`. Else map the strings to `Decimal` and label `simulated`. `MALFORMED` = `{ outcome: 'analysed', providerMode: 'simulated', averageMonthlySalaryCredit: 54800, monthsCovered: 3, monthsWithSalaryCredit: 4 }`. The file contents are never read.

### Guard, providers, module

`GuardedStatementAnalysis` = `withTimeout(() => inner.analyse(i), ms, 'statement-analysis')` + `isStatementAnalysis`, else `ProviderUnavailable('statement-analysis', 'malformed')`. `statementAnalysisProviders` reads `STATEMENT_ANALYSIS_MODE` and `STATEMENT_ANALYSIS_TIMEOUT_MS` and throws `STATEMENT_ANALYSIS_MODE: no <mode> statement analysis provider yet` for a non-simulated mode. The spread goes **last** in `providers`, so every existing production-mode test that expects an earlier category to fail still fails there first.

### Conformance (`statement-analysis.conformance.ts`)

`runStatementAnalysisConformance(client, { analysed, notAnalysed }, expectedMode)` sends each subject one small synthetic PDF-typed buffer, collects `reportProblems`, a wrong mode label and a wrong outcome (`analysed` / `no-analysis`). It does not check the figures. Exported from `index.ts` with `StatementAnalysisSubjects`.

## Decisions

- **Target any grade C in the referral band; `SYN-F2-THIN` scores 610.** Why: cold-start-v1 starts at 620 and moves in steps of 10, so 612 is unreachable without changing the scorecard, which is out of scope. 610 gives the prototype's triggers ("Thin bureau file · Score in referral band").
- **`SYN-F2-THIN`'s bureau is a thin file with one 6,000.00 credit card; income verified at ratio 1 from payroll, `Brightline BPO Services`, 36 months; no core, KYC, AML or fraud blocks.** Why: matches the prototype's APP-1042 (1 trade line, ₱6,000 obligations, Brightline, 3 years, not in core). Verified income is needed for grade C: unverified sets employment to 0 months and caps the score at 590.
- **Inquiry is `{ applicantRef, statements: { fileName, contentType, content: Buffer }[] }`, at least one, validated by the caller.** Why: real providers (Perfios, Ocrolus) take the files, so the contract stays swappable; #57 already validates the upload.
- **Result is `no-analysis` or `analysed` with salary, months covered, months with salary credit, obligations, ADB and returned items.** Why: the issue's output list; "3 of 3 months" is months with a salary credit out of months covered. ADB may be negative (overdraft).
- **Joel's figures: 54,800.00 in 3 of 3 months, one 6,000.00 "Credit card payment (synthetic)", ADB 18,450.00, 0 returned items.** Why: the issue's salary and obligations; ADB and returned items are invented, synthetic.
- **The thin-file referral is a new Scenario in `decisioning-decision-pipeline`, tested in its e2e file.** Why: the pipeline does not call statement analysis (step 01 comes before any statements exist); the bureau and income blocks drive it, so the behaviour belongs to the decision capability.
- **`SYN-F2-THIN`'s bureau and income behaviour is specified in their own capabilities (MODIFIED persona requirements, one Scenario each).** Why: both persona lists are closed, so leaving them untouched would make the specs wrong.
- **Adapter only, no endpoint and no caller.** Why: #57 calls it on upload and stores the result.
- **Unknown reference → `no-analysis`, the category's neutral answer.** Why: same as the bureau's no-hit and income's unverified.

## Rejected

- **Exact score 612.** Needs a scorecard change (new model version) for one number in a demo.
- **Unverified income for `SYN-F2-THIN`, as in the prototype.** Score drops to 570 (grade D), out of the referral band the issue asks for.
- **Document ids instead of file bytes in the inquiry.** Ties the contract to #57's storage, and a real provider needs the file anyway.
- **Checking the file list in the simulator or guard.** Caller validation, like intake's declared income; an empty list is a caller bug, not an outage.
- **Putting the referral Scenario in the statement-analysis spec.** It tests the decision pipeline, not this adapter.

## Risks / Trade-offs

- [`SYN-F2-THIN` adds a bureau hit and a verified income; both specs list their personas as a closed set ("every other reference returns a no-hit / unverified")] → MODIFIED deltas for `integration-hub-credit-bureau` and `integration-hub-income-verification` add the persona to the list, each with one Scenario. No other worktree changes those capabilities.
- [Production-mode tests that boot with every mode set must add `STATEMENT_ANALYSIS_MODE`] → `platform-channel-access.e2e-spec.ts` and the other categories' `OTHER_MODES` lists get it; the spread goes last so earlier "must be set in production" tests still fail on their own variable.
- [#56 and #57 also touch personas or decisioning] → #57 is blocked by this issue; #56 changes workflow capabilities only.
