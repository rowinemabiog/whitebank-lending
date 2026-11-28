# Tasks

## 1. Money type

- [ ] 1.1 Add `decimal.js` to `apps/api` dependencies (`pnpm --filter @whitebank-lending/api add decimal.js`). Verify: `pnpm install --frozen-lockfile` succeeds and `pnpm-lock.yaml` lists it.
- [ ] 1.2 Create `apps/api/src/common/money.ts` per design.md: the cloned `Decimal` (precision 34, ROUND_HALF_UP) and its type, `money()`, `formatMoney()`, `IsMoney()` and `numericTransformer`. Verify: `pnpm --filter @whitebank-lending/api typecheck` passes.
- [ ] 1.3 Add `apps/api/src/common/money.spec.ts`. `IsMoney()` accepts `"150000"`, `"150000.5"` and `"150000.00"`, and rejects `150000` (a number), `"-1"`, `"1e5"`, `"1.234"` and `""`. `numericTransformer` round-trips `"150000.00"` exactly, writes `new Decimal("1e21")` without exponent notation, and passes `null` through both ways. `formatMoney` rounds `0.005` up to `"0.01"`. Verify: the spec passes.
- [ ] 1.4 Add a row for `apps/api/src/common/` (shared plain helpers such as money; not a Nest module) to the AGENTS.md "Where to edit" table. Verify: `pnpm format:check` passes.

## 2. Core banking contract, provider mode and test convention

- [ ] 2.1 Create `apps/api/src/integration-hub/core-banking/core-banking.ts` with `CoreBankingClient`, `Quote`, `QuoteLine`, `ProviderMode`, `CoreUnavailable` and `CoreProductNotFound` per design.md. Verify: typecheck passes.
- [ ] 2.2 Create `integration-hub.module.ts` with the `CoreBankingClient` factory provider applying the four mode rules from design.md, exporting `CoreBankingClient`, and import it in `app.module.ts`. Add `CORE_BANKING_MODE=simulated` with a one-line comment to `apps/api/.env.example`. Verify: typecheck passes, and `openapi.json is up to date` still passes with no diff.
- [ ] 2.3 Add the test-convention rule from design.md to `openspec/config.yaml` under `rules.tasks`. Verify: `pnpm exec openspec validate --all --strict` passes.
- [ ] 2.4 In `apps/api/test/integration-hub-core-banking.e2e-spec.ts`, add the e2e test `Live mode is refused outside production`: with `CORE_BANKING_MODE=live` and `NODE_ENV=test`, compiling `AppModule` rejects with a message containing `live mode is not allowed outside production`. Verify: it passes.
- [ ] 2.5 Add the e2e test `Production requires a provider mode`: with `NODE_ENV=production` and no `CORE_BANKING_MODE`, compiling rejects with `CORE_BANKING_MODE must be set in production`. Verify: it passes.
- [ ] 2.6 Add the e2e test `Unknown provider mode is refused`: `CORE_BANKING_MODE=mock` rejects with a message naming `simulated, sandbox, live`. Verify: it passes.
- [ ] 2.7 Add the e2e test `Mode without a provider is refused`: `CORE_BANKING_MODE=sandbox` rejects with `no sandbox core banking provider yet`. Verify: it passes.

## 3. Simulated core calculation

- [ ] 3.1 Implement `SimulatedCoreBanking` per design.md "Simulated catalogue", "Quote math", "Input assertions" and "Errors". Include the `ponytail:` note naming the actuarial add-on split as the upgrade path. Verify: the tests in 3.2 to 3.6 pass.
- [ ] 3.2 Add the e2e test `Add-on quote matches the hand-checked fixture`: through `app.get(CoreBankingClient)`, assert every figure and all 24 lines as `formatMoney` strings. Verify: it passes.
- [ ] 3.3 Add the e2e test `Annuity quote matches the hand-checked fixture`: assert the totals, EIR `12.68` and all 24 lines of the schedule table, computed independently with Python `decimal` and pasted into the test with a comment saying how it was produced. Verify: it passes.
- [ ] 3.4 Add the e2e test `Unknown core product is rejected`: `SIM-NONE` rejects with a `CoreProductNotFound` whose message contains `SIM-NONE`. Verify: it passes.
- [ ] 3.5 Add the e2e test `Simulated outage raises core unavailable`: `SIM-OUTAGE` rejects with an instance of `CoreUnavailable`. Verify: it passes.
- [ ] 3.6 Add the e2e test `Simulated quote is labelled simulated`: with no `CORE_BANKING_MODE` and `NODE_ENV=test`, the `SIM-PL` quote has `providerMode` `simulated`. Verify: it passes.

## 4. Integration check

- [ ] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test --force` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- `/spec-review`, then the manual check (no visible endpoint: boot the API in each mode and confirm the startup rules), then `/code-review` in a fresh subagent. Repeat until each is clean.
- `/openspec-archive-change`, then check what changed in `openspec/specs/`.
- Pre-merge sync, push, and open the PR with `Closes #5`.
