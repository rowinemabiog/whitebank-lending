# Design

## Context

`seedDemoData` (`apps/api/src/db/seed.ts`) seeds the demo `PL` product for tenant `00000000-0000-4000-8000-000000000001`. It throws first when `NODE_ENV=production` and uses `ON CONFLICT DO NOTHING`, so it is safe to run again. Jest's `globalSetup` runs migrations, then the seed. The Playwright `webServer` runs migrations only. `wt.sh new` and `wt.sh resetdb` leave the database empty.

The personas come from `1795860340000-SeedStaffPersonas.ts` and the tenant from `1795861800000-SeedPhase1Tenant.ts`. Both are merged, so they cannot be edited, and they keep running on every fresh database. Only `staff_sessions` references `staff_users` (`ON DELETE CASCADE`). Nothing references `tenants` by foreign key. Requirements are in `specs/platform-staff-identity/spec.md`.

## Goals / Non-Goals

**Goals:** after `migration:run` alone, a database holds no personas, no demo tenant and no products. After `db:seed`, everything works as it does today.

**Non-Goals:** real tenant onboarding, SSO, and the holiday calendar migration. Its rows are keyed to the Phase 1 tenant id but are real reference data, so they stay.

## Decisions

### Files

| File                                                    | Change                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/db/seed.ts`                               | Inside the existing transaction, before the product: insert tenant (`PHASE1_TENANT`, `Kalinaw Bank`) `ON CONFLICT DO NOTHING`, then the nine personas (moved verbatim from `SeedStaffPersonas`) `ON CONFLICT ("username") DO NOTHING`.                                                                                          |
| `apps/api/src/db/migrations/<ts>-RemoveDemoSeedRows.ts` | Hand-written. `up`: `DELETE FROM staff_users WHERE tenant_id = $1 AND username = ANY($2)` with the nine usernames, then `DELETE FROM tenants WHERE tenant_id = $1`. `down`: does nothing. The usernames are written into the migration file, not imported from `seed.ts`, so the migration never changes when the seed changes. |
| `apps/api/test/platform-staff-identity.e2e-spec.ts`     | Three new tests, one per new Scenario (see Tests).                                                                                                                                                                                                                                                                              |
| `apps/staff/playwright.config.ts`                       | api `webServer` command: `… migration:run && pnpm --filter @whitebank-lending/api exec node dist/db/seed.js && pnpm --filter @whitebank-lending/api start`.                                                                                                                                                                     |
| `.claude/skills/ship-issue/wt.sh`                       | `new`: after `pnpm install`, run `pnpm --filter @whitebank-lending/api migration:run` then `db:seed` in the worktree. `resetdb`: after recreating, do the same in the issue's worktree when it exists; with no worktree, leave the database empty. Update the header comment.                                                   |
| `docs/adr/0008-demo-data-in-db-seed.md`                 | The rule (below).                                                                                                                                                                                                                                                                                                               |
| `AGENTS.md`                                             | Drop "(#37 moves the older persona and tenant seeds)".                                                                                                                                                                                                                                                                          |

### ADR-0008 rules

- R1: Migrations carry schema and real reference data only (for example, the Philippine holiday calendar).
- R2: Synthetic demo data (tenants, staff personas, products, anything else fictional) goes in `seedDemoData`. It refuses `NODE_ENV=production` before writing and is safe to run again.
- R3: Records the clean-up: `SeedStaffPersonas` and `SeedPhase1Tenant` stay (merged migrations are never edited), and `RemoveDemoSeedRows` deletes their rows everywhere. It also notes that the holiday seed is keyed to the Phase 1 tenant id.
- Consequences: an api configured with `CHANNEL_CLIENT_TENANT_ID` (the `.env.example` default is the Phase 1 tenant) refuses to start until `db:seed` has run, because ADR-0007 R2 requires that tenant to exist. Production must name a real onboarded tenant.

### Tests

All in `platform-staff-identity.e2e-spec.ts`. Jest runs `--runInBand`, so the throwaway database never races another suite.

- `Migrations alone create no personas or tenant`: derive `<db>_fresh` from `DATABASE_URL`; `DROP DATABASE IF EXISTS … WITH (FORCE)` then `CREATE DATABASE` through the suite's `DataSource`; open a second `DataSource` with `dataSourceOptions` and the new URL; `runMigrations()`; assert that `staff_users`, `tenants` and `loan_products` are all empty (products too, per the issue's acceptance); destroy and drop it in `finally`.
- `Removing demo personas leaves other tenants unchanged`: in the same throwaway-database helper, run the migrations, then `seedDemoData`, then insert another tenant and one staff user; call `new RemoveDemoSeedRows…().up(queryRunner)`; assert the nine personas and the Phase 1 tenant are gone and the other tenant and user remain.
- `Demo seed in production writes no personas or tenant`: count `staff_users` and `tenants`, set `NODE_ENV=production`, expect `seedDemoData` to reject, restore `NODE_ENV`, and assert the counts are unchanged. This runs on the shared test database.

The existing `Seeded personas are listed` and `Demo seed runs again without duplicates` (products) tests then also cover the seed creating the personas and running again.

### Decisions (grill, #37)

- **Delete existing rows in a new migration, production included.** Why: merged seed migrations still run on every fresh database. Without a deleting migration, "migration:run alone has no personas" cannot hold. Deleting only by Phase 1 tenant + the nine usernames, and the one tenant id, touches nothing the seed does not recreate.
- **`down()` does nothing.** Why: reverting the clean-up would put demo data back through a migration, which is what R1 forbids. Reverting further still works, because the old seed migrations' `down` deletes rows that are no longer there.
- **Test "migrations alone" in a throwaway database inside Jest.** Why: the shared test database is always seeded, and the `whitebank` user can create databases locally and in CI.
- **Add a staff-identity Scenario for the production refusal.** Why: the existing products test counts only products, and the acceptance says the seed "writes nothing".
- **ADR-0008, not ADR-0007.** Why: 0007 is already channel client credentials.

### Rejected

- **Leave existing rows; only new environments skip them.** Why not: fails acceptance criterion 2, and production would still get the personas from the merged migrations.
- **Manual check only for the fresh-database criterion.** Why not: it regresses silently the next time someone adds a seed migration.
- **Rely on the products test for the production refusal.** Why not: it does not prove that no personas or tenants were written.
- **Import the persona list from `seed.ts` into the migration.** Why not: a migration must never change after merge, and an import would change it whenever the seed changes.

## Risks / Trade-offs

- [Developers' open staff sessions disappear at the next `migration:run`] → Run `db:seed` and sign in again. AGENTS.md already lists both commands.
- [A future migration inserts demo data again] → ADR-0008 R1, and the "Migrations alone" test fails.
- [`wt.sh new` now builds the api and takes longer] → Accepted. A worktree is created once per issue.

## Migration Plan

Deploy as usual. `RemoveDemoSeedRows` runs once. No production tenant or staff exists yet, so nothing real is deleted. Rollback is a no-op.
