# Tasks

## 1. Schema and contract

- [x] 1.1 Create `apps/api/src/products/loan-product.entity.ts` with `LoanProduct` and `LoanProductRate` (columns, unique index and `@Check` constraints per design.md "Tables", `numericTransformer` on every numeric column). Verify: typecheck passes.
- [x] 1.2 Generate `CreateLoanProducts` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateLoanProducts` and check it creates both tables, the unique index, the foreign key with `ON DELETE CASCADE`, and every CHECK. Verify: `migration:run` applies it on `whitebank_lending_11`.
- [x] 1.3 Create `apps/api/src/db/seed.ts` (`seedDemoData`) inserting `PL` v1 and its five rates for tenant `00000000-0000-4000-8000-000000000001` with the design.md figures, refusing production, and safe to run again. Add the `db:seed` script and call `seedDemoData` from `apps/api/test/global-setup.ts` after the migrations. Add `db:seed` to AGENTS.md Commands and to the ship-issue manual-test step. Verify: `db:seed` runs twice, and exits 1 under `NODE_ENV=production`.
- [x] 1.4 Create `products.service.ts` (`ProductTerms`, `RiskGrade`, `RISK_GRADES`, `list`, `getPublished`, `getVersion` per design.md "Service"), `products.controller.ts` (`ProductDto`, `ProductRateDto`, the two GET routes per design.md "HTTP"), `products.module.ts` and `index.ts`. Register `ProductsModule` in `app.module.ts`. Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: lint and typecheck pass, and the `openapi.json is up to date` test passes.

## 2. Scenarios (`apps/api/test/products-loan-products.e2e-spec.ts`)

Boot `AppModule` with `IDENTITY_MODE=simulated`. Sign in as the seeded `officer` for the Phase 1 tenant. For a fresh tenant, insert a `StaffUser` for it and sign in. Insert other products only into fresh random tenants, and delete them in `afterEach`.

- [x] 2.1 Add the e2e test `Product list returns the seeded personal loan`: the list body contains `PL` with exactly the spec's terms, every amount, the fee and every rate a string (`"20000.00"`, `"14.40"`, …). Verify: it passes.
- [x] 2.2 Add the e2e test `Another tenant's products are never listed`: with `XL` inserted for a fresh tenant, the Phase 1 user's list has codes `['PL']`. Verify: it passes.
- [x] 2.3 Add the e2e test `Unauthenticated product request is refused`: `GET /v1/products` and `GET /v1/products/PL` without a token are each a 401 problem. Verify: it passes.
- [x] 2.4 Add the e2e test `Product is read by code`: `GET /v1/products/PL` equals the `PL` entry of the list. Verify: it passes.
- [x] 2.5 Add the e2e test `Unknown product code returns 404`: `GET /v1/products/ZZ` is a 404 problem. Verify: it passes.
- [x] 2.6 Add the e2e test `Another tenant's product code returns 404`: with `XL` inserted for a fresh tenant, the Phase 1 user's `GET /v1/products/XL` is a 404 problem. Verify: it passes.
- [x] 2.7 Add the e2e test `Newer version becomes the published version`: a fresh tenant with `PL` v1 and v2 and a signed-in user of it; `GET /v1/products/PL` has version 2, and the list has exactly one entry, `PL` version 2. Verify: it passes.
- [x] 2.8 Add the e2e test `Pinned version stays readable after a newer version is published`: a fresh tenant with `PL` v1 (A 14.40) and v2 (A 13.90); `app.get(ProductsService).getVersion(tenant, 'PL', 1)` has version 1 and a grade A rate formatting as `14.40`. Verify: it passes.
- [x] 2.9 Add the e2e test `Another tenant's pinned version is not returned`: with `XL` v1 for a fresh tenant, `getVersion(<Phase 1 tenant>, 'XL', 1)` is `null`. Verify: it passes.
- [x] 2.10 Add the e2e test `Demo seed runs again without duplicates`: after `seedDemoData` runs again, the Phase 1 list has exactly one `PL`, equal to the seeded terms. Verify: it passes.
- [x] 2.11 Add the e2e test `Demo seed is refused in production`: with `NODE_ENV=production`, `seedDemoData` rejects with `Demo seed is refused in production` and the `loan_products` row count is unchanged. Verify: it passes.

## 3. Follow-up

No repo doc lists API routes; `openapi.json` (1.4) is the only doc change.

- [x] 3.1 Open the follow-up GitHub issue "feat(products): open product reads to channel clients", blocked by #10 and #11, labelled `products`. Verify: `gh issue view` shows it.

## 4. Integration check

- [x] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- `/spec-review`, a manual check through Swagger and `curl` on the worktree API port, then `/code-review` in a fresh subagent.
- `/openspec-archive-change`, then check what changed in `openspec/specs/`.
- Pre-merge sync, push, and open the PR with `Closes #11`.
