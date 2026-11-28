# Tasks

## 1. Shared provider plumbing

- [ ] 1.1 Create `integration-hub/provider-mode.ts` with `ProviderMode`, `resolveMode(envVar, label)` and `timeoutMs(envVar)` per design.md. Move `ProviderMode` there and re-export it from `core-banking/core-banking.ts`. Verify: typecheck passes.
- [ ] 1.2 Move the core-banking factory into `core-banking/core-banking.providers.ts` as `coreBankingProviders`, using `resolveMode('CORE_BANKING_MODE', 'core banking')`. `integration-hub.module.ts` lists `...coreBankingProviders`. Verify: `apps/api/test/integration-hub-core-banking.e2e-spec.ts` passes unchanged.
- [ ] 1.3 Create `integration-hub/provider-unavailable.ts` with `ProviderUnavailable(category, reason)` and `withTimeout(promise, ms, category)` per design.md "Guard". Verify: typecheck passes.

## 2. Credit-bureau contract, personas and simulator

- [ ] 2.1 Create `credit-bureau/credit-bureau.ts` with `CreditBureauClient`, `BureauInquiry`, `CreditReport`, `ActiveLoan` and `isCreditReport` per design.md. Verify: typecheck passes.
- [ ] 2.2 Create `simulated/personas.ts` with the six personas from the design.md table. Synthetic refs and labels only. Verify: typecheck passes.
- [ ] 2.3 Create `credit-bureau/simulated-credit-bureau.ts` per design.md "Simulator behaviour", and `credit-bureau/guarded-credit-bureau.ts` per "Guard". Verify: typecheck passes.
- [ ] 2.4 Create `credit-bureau/credit-bureau.providers.ts` (`creditBureauProviders`, reading `CREDIT_BUREAU_MODE` and `CREDIT_BUREAU_TIMEOUT_MS`). Add the spread and the `CreditBureauClient` export to `integration-hub.module.ts`, and the new public names to `index.ts`. Add both env vars with one-line comments to `apps/api/.env.example`. Verify: typecheck passes, and the `openapi.json is up to date` test passes with no diff.

## 3. Bureau Scenarios (`apps/api/test/integration-hub-credit-bureau.e2e-spec.ts`)

Boot `AppModule` and use `app.get(CreditBureauClient)` as the core-banking suite does. Set and restore `CREDIT_BUREAU_MODE`, `CREDIT_BUREAU_TIMEOUT_MS`, `CORE_BANKING_MODE` and `NODE_ENV` in `afterEach`.

- [ ] 3.1 Add the e2e test `Unknown reference returns no-hit`: `SYN-NOBODY` resolves to `{ outcome: 'no-hit', providerMode: 'simulated' }`. Verify: it passes.
- [ ] 3.2 Add the e2e test `Thin-file persona returns a hit without a score`: `SYN-THIN-FILE` is a hit with `score` null, `activeLoans` `[]` and `worstDelinquencyDays` 0. Verify: it passes.
- [ ] 3.3 Add the e2e test `Prime persona returns a report labelled simulated`: with no `CREDIT_BUREAU_MODE` and `NODE_ENV=test`, `SYN-F1-PRIME` is a hit labelled `simulated` with score 780, worst 0, and one `personal` loan whose amounts format as `85000.00` and `4500.00`. Verify: it passes.
- [ ] 3.4 Add the e2e test `Outage persona returns provider unavailable within the timeout`: with timeout 200, `SYN-OUTAGE` rejects in under 200 ms with a `ProviderUnavailable` whose category is `credit-bureau` and reason is `outage`. Verify: it passes.
- [ ] 3.5 Add the e2e test `Malformed reply returns provider unavailable without a crash`: `SYN-MALFORMED` rejects with a `ProviderUnavailable` with reason `malformed`, then `SYN-F1-PRIME` on the same app resolves to a hit. Verify: it passes.
- [ ] 3.6 Add the e2e test `Unanswered pull times out as provider unavailable`: with timeout 200, `SYN-TIMEOUT` rejects with reason `timeout` after at least 190 ms and in under 1000 ms. Verify: it passes, and Jest exits without an open-handle warning.
- [ ] 3.7 Add the e2e test `Invalid bureau timeout is refused`: `CREDIT_BUREAU_TIMEOUT_MS=soon` makes compiling `AppModule` reject with `positive whole number of milliseconds`. Verify: it passes.
- [ ] 3.8 Add the e2e test `Live bureau mode is refused outside production`: `CREDIT_BUREAU_MODE=live` rejects with `live mode is not allowed outside production`. Verify: it passes.
- [ ] 3.9 Add the e2e test `Production requires a bureau provider mode`: with `NODE_ENV=production`, `CORE_BANKING_MODE=simulated` and no `CREDIT_BUREAU_MODE`, compiling rejects with `CREDIT_BUREAU_MODE must be set in production`. Verify: it passes.
- [ ] 3.10 Add the e2e test `Unknown bureau provider mode is refused`: `CREDIT_BUREAU_MODE=mock` rejects with a message naming `simulated, sandbox, live`. Verify: it passes.
- [ ] 3.11 Add the e2e test `Bureau mode without a provider is refused`: `CREDIT_BUREAU_MODE=sandbox` rejects with `no sandbox credit bureau provider yet`. Verify: it passes.

## 4. Conformance suite

- [ ] 4.1 Create `credit-bureau/credit-bureau.conformance.ts` with `runCreditBureauConformance(client, subjects, expectedMode)` per design.md, and export it from `index.ts`. Verify: typecheck passes.
- [ ] 4.2 Create `apps/api/test/fixtures/broken-credit-bureau.ts`: a `CreditBureauClient` returning score 1200, no `providerMode`, and amounts as JS numbers. Verify: typecheck passes.
- [ ] 4.3 Add the e2e test `Conformance suite passes the simulator and fails a broken provider`. The suite against `app.get(CreditBureauClient)` with `{ hit: 'SYN-F1-PRIME', thinFile: 'SYN-THIN-FILE', noHit: 'SYN-NOBODY' }` and `'simulated'` returns `[]`. Against the broken fixture it returns a non-empty list naming the score and the mode label. Verify: it passes.

## 5. Docs

- [ ] 5.1 Write `docs/integration-hub.md` (folder layout, the add-a-category recipe, the `ProviderUnavailable` rule) per design.md. Add an AGENTS.md "Where to edit" row for a new provider category pointing at it. Verify: `pnpm format:check` passes.
- [ ] 5.2 Amend ADR-0002 R2 with the provider-mode clarification and the dated note under Status, per design.md. Verify: `pnpm format:check` passes.

## 6. Integration check

- [ ] 6.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- `/spec-review`, the manual check (no endpoint: boot the API in each bureau mode and timeout setting and confirm the startup rules), then `/code-review` in a fresh subagent.
- `/openspec-archive-change`, then check what changed in `openspec/specs/`.
- Pre-merge sync, push, and open the PR with `Closes #9`.
