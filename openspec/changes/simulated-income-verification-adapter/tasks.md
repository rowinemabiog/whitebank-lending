## 1. Contract, personas and simulator

- [ ] 1.1 Create `apps/api/src/integration-hub/income-verification/income-verification.ts` with `IncomeVerificationClient`, `IncomeInquiry`, `IncomeSource`, `IncomeVerification`, `verificationProblems` and `isIncomeVerification` per design.md "Contract". Verify: typecheck passes.
- [ ] 1.2 Add `IncomeBehaviour` and `Persona.income` to `simulated/personas.ts`, fill the income blocks and add `SYN-INCOME-MISMATCH` and `SYN-NO-INCOME-RECORD` per the design.md table. Synthetic refs and fictional labels only. Verify: typecheck passes.
- [ ] 1.3 Create `income-verification/simulated-income-verification.ts` per design.md "Simulator" and `income-verification/guarded-income-verification.ts` per "Guard, providers, module". Verify: typecheck passes.
- [ ] 1.4 Create `income-verification/income-verification.providers.ts` (`incomeVerificationProviders`). Add the spread and the `IncomeVerificationClient` export to `integration-hub.module.ts` and the public names to `index.ts`. Add `INCOME_VERIFICATION_MODE` and `INCOME_VERIFICATION_TIMEOUT_MS` with one-line comments to `apps/api/.env.example`. Verify: typecheck passes and the `openapi.json is up to date` test passes with no diff.

## 2. Conformance suite

- [ ] 2.1 Create `income-verification/income-verification.conformance.ts` with `runIncomeVerificationConformance(client, subjects, expectedMode)` and `IncomeConformanceSubjects` per design.md "Conformance", exported from `index.ts`. Verify: typecheck passes.
- [ ] 2.2 Create `apps/api/test/fixtures/broken-income-verification.ts`: an `IncomeVerificationClient` returning `verified` with `verifiedMonthlyIncome` as a JS number, no `providerMode`, source `'bank'`, employer and months valid. Verify: typecheck passes.

## 3. Scenarios (`apps/api/test/integration-hub-income-verification.e2e-spec.ts`)

Boot `AppModule` and use `app.get(IncomeVerificationClient)`, copying the bureau suite's `boot`, `startupError` and `failure` helpers. Set and restore `INCOME_VERIFICATION_MODE`, `INCOME_VERIFICATION_TIMEOUT_MS`, `CREDIT_BUREAU_MODE`, `CORE_BANKING_MODE` and `NODE_ENV` in `afterEach`. Compare amounts with `formatMoney`.

- [ ] 3.1 e2e test `Unknown reference returns unverified`: `SYN-NOBODY` at 50000.00 resolves to `{ outcome: 'unverified', providerMode: 'simulated' }`. Verify: it passes.
- [ ] 3.2 e2e test `No-record persona returns unverified`: `SYN-NO-INCOME-RECORD` at 56000.00 resolves to the same. Verify: it passes.
- [ ] 3.3 e2e test `Prime persona returns verified income equal to declared, labelled simulated`: with no `INCOME_VERIFICATION_MODE` and `NODE_ENV=test`, `SYN-F1-PRIME` at 78000.00 is verified, `simulated`, `78000.00`, `payroll`, `Lumen Health Systems`, 24. Verify: it passes.
- [ ] 3.4 e2e test `Mismatch persona returns verified income more than 15% below declared`: `SYN-INCOME-MISMATCH` at 85000.00 is verified, `simulated`, `63750.00`, `employer`, `Meridian Logistics Inc.`, 18. Verify: it passes.
- [ ] 3.5 e2e test `Income outage persona returns provider unavailable within the timeout`: with timeout 200, `SYN-OUTAGE` rejects in under 200 ms with `ProviderUnavailable` category `income-verification`, reason `outage`. Verify: it passes.
- [ ] 3.6 e2e test `Malformed income reply returns provider unavailable without a crash`: `SYN-MALFORMED` rejects with reason `malformed`, then `SYN-F1-PRIME` on the same app resolves to verified. Verify: it passes.
- [ ] 3.7 e2e test `Unanswered income verification times out as provider unavailable`: with timeout 200, `SYN-TIMEOUT` rejects with reason `timeout` after at least 190 ms and in under 1000 ms. Verify: it passes, and Jest exits without an open-handle warning.
- [ ] 3.8 e2e test `Invalid income verification timeout is refused`: `INCOME_VERIFICATION_TIMEOUT_MS=soon` makes compiling `AppModule` reject with `positive whole number of milliseconds`. Verify: it passes.
- [ ] 3.9 e2e test `Live income verification mode is refused outside production`: `INCOME_VERIFICATION_MODE=live` rejects with `live mode is not allowed outside production`. Verify: it passes.
- [ ] 3.10 e2e test `Production requires an income verification provider mode`: with `NODE_ENV=production`, `CORE_BANKING_MODE=simulated`, `CREDIT_BUREAU_MODE=simulated` and no `INCOME_VERIFICATION_MODE`, compiling rejects with `INCOME_VERIFICATION_MODE must be set in production`. Verify: it passes.
- [ ] 3.11 e2e test `Unknown income verification provider mode is refused`: `INCOME_VERIFICATION_MODE=mock` rejects with a message naming `simulated, sandbox, live`. Verify: it passes.
- [ ] 3.12 e2e test `Income verification mode without a provider is refused`: `INCOME_VERIFICATION_MODE=sandbox` rejects with `no sandbox income verification provider yet`. Verify: it passes.
- [ ] 3.13 e2e test `Income conformance suite passes the simulator and fails a broken provider`: against `app.get(IncomeVerificationClient)` with `{ verified: 'SYN-F1-PRIME', unverified: 'SYN-NOBODY' }` and `'simulated'` it returns `[]`; against the broken fixture it returns failures naming `verifiedMonthlyIncome`, `providerMode` and `source`. Verify: it passes.

## 4. Docs

- [ ] 4.1 In `docs/integration-hub.md`, name income verification among the built categories in the opening paragraph. Verify: `pnpm format:check` passes.

## 5. Integration check

- [ ] 5.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
