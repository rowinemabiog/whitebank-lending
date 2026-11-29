## 1. Contract, personas and simulator

- [ ] 1.1 Create `apps/api/src/integration-hub/statement-analysis/statement-analysis.ts` with `StatementAnalysisClient`, `StatementFile`, `StatementInquiry`, `RecurringObligation`, `StatementAnalysis`, `reportProblems` and `isStatementAnalysis` per design.md "Contract". Verify: typecheck passes.
- [ ] 1.2 Add `Persona.statements` to `simulated/personas.ts`; add `SYN-F2-THIN` with its `bureau`, `income` and `statements` blocks per the design.md table; add `statements: { fail: … }` to `SYN-OUTAGE`, `SYN-TIMEOUT` and `SYN-MALFORMED`. Synthetic refs and fictional labels only. Verify: typecheck passes.
- [ ] 1.3 Create `statement-analysis/simulated-statement-analysis.ts` per design.md "Simulator" (through `simulate()`) and `statement-analysis/guarded-statement-analysis.ts` per "Guard, providers, module". Verify: typecheck passes.
- [ ] 1.4 Create `statement-analysis/statement-analysis.providers.ts` (`statementAnalysisProviders`). Add the spread **last** in `providers` and `StatementAnalysisClient` to `exports` in `integration-hub.module.ts`; export the public names from `index.ts`. Add `STATEMENT_ANALYSIS_MODE` and `STATEMENT_ANALYSIS_TIMEOUT_MS` with one-line comments to `apps/api/.env.example`. Verify: typecheck passes and `openapi.json` is unchanged.
- [ ] 1.5 Add `STATEMENT_ANALYSIS_MODE: 'simulated'` to every e2e test that boots `AppModule` with `NODE_ENV=production` and expects it to start (`platform-channel-access.e2e-spec.ts`), and to the saved/restored variable lists that hold every mode (`OTHER_MODES` in `integration-hub-esignature.e2e-spec.ts` and the like). Verify: those suites pass.

## 2. Conformance suite

- [ ] 2.1 Create `statement-analysis/statement-analysis.conformance.ts` with `runStatementAnalysisConformance(client, subjects, expectedMode)` and `StatementAnalysisSubjects` per design.md "Conformance", exported from `index.ts`. Verify: typecheck passes.
- [ ] 2.2 Create `apps/api/test/fixtures/broken-statement-analysis.ts`: a `StatementAnalysisClient` returning `analysed` with `averageMonthlySalaryCredit` as a JS number, no `providerMode`, and `monthsWithSalaryCredit` 4 of `monthsCovered` 3; other fields valid. Verify: typecheck passes.

## 3. Scenarios (`apps/api/test/integration-hub-statement-analysis.e2e-spec.ts`)

Boot `AppModule` and use `app.get(StatementAnalysisClient)`, copying the income suite's `boot`, `startupError` and `failure` helpers. Save and restore `STATEMENT_ANALYSIS_MODE`, `STATEMENT_ANALYSIS_TIMEOUT_MS`, every other `<CATEGORY>_MODE` and `NODE_ENV`. Inquiries carry synthetic buffers (`Buffer.from('synthetic statement')`, `application/pdf`). Compare amounts with `formatMoney`.

- [ ] 3.1 e2e test `Unknown reference returns no analysis`: `SYN-NOBODY` with one statement resolves to `{ outcome: 'no-analysis', providerMode: 'simulated' }`. Verify: it passes.
- [ ] 3.2 e2e test `F2 thin-file persona returns salary over 3 of 3 months, labelled simulated`: with no `STATEMENT_ANALYSIS_MODE` and `NODE_ENV=test`, `SYN-F2-THIN` with 3 statements is analysed, `simulated`, `54800.00`, 3 of 3, one obligation `6000.00`, ADB `18450.00`, 0 returned items. Verify: it passes.
- [ ] 3.3 e2e test `Statement analysis outage persona returns provider unavailable within the timeout`: with timeout 200, `SYN-OUTAGE` rejects in under 200 ms with `ProviderUnavailable` category `statement-analysis`, reason `outage`. Verify: it passes.
- [ ] 3.4 e2e test `Malformed statement analysis reply returns provider unavailable without a crash`: `SYN-MALFORMED` rejects with reason `malformed`, then `SYN-F2-THIN` on the same app resolves to analysed. Verify: it passes.
- [ ] 3.5 e2e test `Unanswered statement analysis times out as provider unavailable`: with timeout 200, `SYN-TIMEOUT` rejects with reason `timeout` after at least 190 ms and in under 1000 ms. Verify: it passes, and Jest exits without an open-handle warning.
- [ ] 3.6 e2e test `Invalid statement analysis timeout is refused`: `STATEMENT_ANALYSIS_TIMEOUT_MS=soon` makes compiling `AppModule` reject with `positive whole number of milliseconds`. Verify: it passes.
- [ ] 3.7 e2e test `Live statement analysis mode is refused outside production`: `STATEMENT_ANALYSIS_MODE=live` rejects with `live mode is not allowed outside production`. Verify: it passes.
- [ ] 3.8 e2e test `Production requires a statement analysis provider mode`: with `NODE_ENV=production`, every other `<CATEGORY>_MODE=simulated` and no `STATEMENT_ANALYSIS_MODE`, compiling rejects with `STATEMENT_ANALYSIS_MODE must be set in production`. Verify: it passes.
- [ ] 3.9 e2e test `Unknown statement analysis provider mode is refused`: `STATEMENT_ANALYSIS_MODE=mock` rejects with a message naming `simulated, sandbox, live`. Verify: it passes.
- [ ] 3.10 e2e test `Statement analysis mode without a provider is refused`: `STATEMENT_ANALYSIS_MODE=sandbox` rejects with `no sandbox statement analysis provider yet`. Verify: it passes.
- [ ] 3.11 e2e test `Statement analysis conformance suite passes the simulator and fails a broken provider`: against `app.get(StatementAnalysisClient)` with `{ analysed: 'SYN-F2-THIN', notAnalysed: 'SYN-NOBODY' }` and `'simulated'` it returns `[]`; against the broken fixture it returns failures naming `averageMonthlySalaryCredit`, `providerMode` and `monthsWithSalaryCredit`. Verify: it passes.

## 4. Persona Scenarios in other capabilities

- [ ] 4.1 e2e test `F2 thin-file persona returns a thin file with one credit card` in `apps/api/test/integration-hub-credit-bureau.e2e-spec.ts`: `SYN-F2-THIN` is a hit, score null, one `credit-card` loan `42000.00` / `6000.00`, worst delinquency 0. Verify: it passes.
- [ ] 4.2 e2e test `F2 thin-file persona returns verified income equal to declared` in `apps/api/test/integration-hub-income-verification.e2e-spec.ts`: `SYN-F2-THIN` at 56000.00 is verified, `simulated`, `56000.00`, `payroll`, `Brightline BPO Services`, 36. Verify: it passes.
- [ ] 4.3 e2e test `F2 thin-file persona is referred with a thin-file trigger in the referral band` in `apps/api/test/decisioning-decision-pipeline.e2e-spec.ts`: `submit(t, 'SYN-F2-THIN', { birthDate: bornAged(27), amount: money('200000.00'), tenorMonths: 36, declaredMonthlyIncome: money('56000.00') })` gives outcome `referred`, score 610, grade `C`, `bureau_file` failed and the other 8 rules passed, trigger codes exactly `THIN_FILE` and `SCORE_IN_REFERRAL_BAND`. Verify: it passes.

## 5. Docs

- [ ] 5.1 In `docs/integration-hub.md`, name statement analysis among the built categories in the opening paragraph. Verify: `pnpm format:check` passes.

## 6. Integration check

- [ ] 6.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
