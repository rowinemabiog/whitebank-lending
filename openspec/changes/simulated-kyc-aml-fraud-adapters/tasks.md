# Tasks

## 1. Contracts and personas

- [x] 1.1 Create `integration-hub/kyc/kyc.ts`, `aml/aml.ts` and `fraud/fraud.ts`, each with its client class, inquiry and result types, `reportProblems` and `is<Result>`, per design.md "Contracts" and "`reportProblems` per category". Verify: typecheck passes.
- [x] 1.2 In `simulated/personas.ts`, add `Behaviour<R>` and the `kyc`, `aml` and `fraud` blocks, filled per the design.md persona table, including the new `SYN-FRAUD-HIGH` and `SYN-KYC-FAIL`. Synthetic refs and labels only. Verify: typecheck passes, and the credit-bureau e2e suite passes unchanged.

## 2. Simulators, guards and wiring

- [x] 2.1 Create `simulated/simulate.ts` and the three simulators (`simulated-kyc.ts`, `simulated-aml.ts`, `simulated-fraud.ts`) per design.md "Simulators share `simulate()`". Verify: typecheck passes.
- [x] 2.2 Create `guarded-kyc.ts`, `guarded-aml.ts` and `guarded-fraud.ts`, and `kyc.providers.ts`, `aml.providers.ts` and `fraud.providers.ts`, per design.md "Guards and provider arrays". Verify: typecheck passes.
- [x] 2.3 Add the three spreads after `...creditBureauProviders` and the three client exports to `integration-hub.module.ts`. Add the public names (clients, result and inquiry types, conformance functions and subject types) to `index.ts`. Add the six env vars with one-line comments to `apps/api/.env.example`. Verify: typecheck passes, the credit-bureau and core-banking e2e suites pass unchanged, and the `openapi.json is up to date` test passes with no diff.

## 3. Conformance suites

- [x] 3.1 Create `kyc.conformance.ts`, `aml.conformance.ts` and `fraud.conformance.ts` per design.md "Conformance suites". Verify: typecheck passes.
- [x] 3.2 Create `apps/api/test/fixtures/broken-screening.ts` with `BrokenKyc` (no `providerMode`, pass with reasons), `BrokenAml` (no `providerMode`, a match with no entries) and `BrokenFraud` (no `providerMode`, high with no signals). Verify: typecheck passes.

## 4. Scenarios (`apps/api/test/integration-hub-screening-checks.e2e-spec.ts`)

Boot `AppModule` and use `app.get(KycClient | AmlClient | FraudClient)`, as the credit-bureau suite does. Before each test, set `KYC_MODE`, `AML_MODE`, `FRAUD_MODE`, their `_TIMEOUT_MS` vars, `CREDIT_BUREAU_MODE`, `CORE_BANKING_MODE` and `NODE_ENV`; restore them in `afterEach`. Shared Scenarios loop over a category table per design.md "Scenario tests loop over categories".

- [x] 4.1 Add the e2e test `KYC-fail persona fails identity verification with reasons`: `SYN-KYC-FAIL` resolves to `{ outcome: 'fail', liveness: 'fail', reasons: ['face-mismatch', 'liveness-failed'], providerMode: 'simulated' }`. Verify: it passes.
- [x] 4.2 Add the e2e test `Sanctions persona returns an AML match with list and summary`: `SYN-F6-SANCTIONS` resolves to a match labelled `simulated` with one entry `OFAC SDN (simulated)` / `94% name match (synthetic)`. Verify: it passes.
- [x] 4.3 Add the e2e test `Fraud persona returns high risk with signals`: `SYN-FRAUD-HIGH` resolves to `high`, labelled `simulated`, with signal codes `velocity` and `duplicate-identity`, each with a non-empty description. Verify: it passes.
- [x] 4.4 Add the e2e test `Prime persona passes all three screening checks, labelled simulated`: with the three mode vars unset and `NODE_ENV=test`, `SYN-F1-PRIME` gives KYC pass/liveness pass/no reasons, AML clear and fraud low with no signals, all `simulated`. Verify: it passes.
- [x] 4.5 Add the e2e test `Unknown reference passes every screening check`: `SYN-NOBODY` gives the same neutral answers, all `simulated`. Verify: it passes.
- [x] 4.6 Add the e2e test `Outage persona returns provider unavailable in each screening category`: with each timeout at 200, `SYN-OUTAGE` rejects in each category in under 200 ms with `ProviderUnavailable` `[category, 'outage']`. Verify: it passes.
- [x] 4.7 Add the e2e test `Malformed screening reply returns provider unavailable without a crash`: `SYN-MALFORMED` rejects in each category with `[category, 'malformed']`, then `SYN-F1-PRIME` succeeds in each category on the same app. Verify: it passes.
- [x] 4.8 Add the e2e test `Unanswered screening check times out as provider unavailable`: with each timeout at 200, `SYN-TIMEOUT` rejects in each category with `[category, 'timeout']` after at least 190 ms and in under 1000 ms. Verify: it passes, and Jest exits without an open-handle warning.
- [x] 4.9 Add the e2e test `Invalid screening timeout is refused`: for each of `KYC_TIMEOUT_MS`, `AML_TIMEOUT_MS` and `FRAUD_TIMEOUT_MS` set to `soon`, compiling `AppModule` rejects with `<VAR> must be a positive whole number of milliseconds`. Verify: it passes.
- [x] 4.10 Add the e2e test `Live screening mode is refused outside production`: for each mode var set to `live`, compiling rejects with `<VAR>: live mode is not allowed outside production`. Verify: it passes.
- [x] 4.11 Add the e2e test `Production requires each screening provider mode`: with `NODE_ENV=production`, `CORE_BANKING_MODE` and `CREDIT_BUREAU_MODE` set, and each screening mode var left unset in turn (the other two set), compiling rejects with `<VAR> must be set in production`. Verify: it passes.
- [x] 4.12 Add the e2e test `Unknown screening provider mode is refused`: for each mode var set to `mock`, compiling rejects with a message naming `simulated, sandbox, live`. Verify: it passes.
- [x] 4.13 Add the e2e test `Screening mode without a provider is refused`: for each mode var set to `sandbox`, compiling rejects with `no sandbox KYC provider yet`, `no sandbox AML provider yet` or `no sandbox fraud provider yet`. Verify: it passes.
- [x] 4.14 Add the e2e test `Screening conformance suites pass the simulators and fail broken providers`. Run the three suites against the injected clients with `{ pass: 'SYN-F1-PRIME', fail: 'SYN-KYC-FAIL' }`, `{ clear: 'SYN-F1-PRIME', match: 'SYN-F6-SANCTIONS' }` and `{ low: 'SYN-F1-PRIME', high: 'SYN-FRAUD-HIGH' }` and `'simulated'`: each returns `[]`. Against each broken fixture, each returns failures naming `providerMode` and the broken field. Verify: it passes.

## 5. Docs

- [x] 5.1 In `docs/integration-hub.md`, list `kyc/`, `aml/` and `fraud/` alongside `credit-bureau/`, and mention `simulated/simulate.ts` for the shared delay and failure modes. Verify: `pnpm format:check` passes.

## 6. Integration check

- [x] 6.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
