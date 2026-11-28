# Tasks

## 1. Migration and seed

- [ ] 1.1 Hand-write `apps/api/src/db/migrations/<ts>-RemoveDemoSeedRows.ts` per design.md "Files": `up` deletes the nine personas (Phase 1 tenant + usernames written into the file) and then the Phase 1 tenant; `down` does nothing. Use the current timestamp. Verify: on the worktree database, after `migration:run`, `staff_users` and `tenants` hold no Phase 1 rows.
- [ ] 1.2 Extend `seedDemoData` in `apps/api/src/db/seed.ts` to insert the Phase 1 tenant and the nine personas (moved from `SeedStaffPersonas`, exported as `PROTOTYPE_PERSONAS`) before the product, inside the same transaction, with `ON CONFLICT DO NOTHING`. Verify: `db:seed` twice leaves 9 personas, 1 Phase 1 tenant and 1 `PL` product.

## 2. Tooling

- [ ] 2.1 Change the api `webServer` command in `apps/staff/playwright.config.ts` to run the seed between `migration:run` and `start`. Verify: `pnpm --filter @whitebank-lending/staff test` (Playwright) passes, including `Sign-in page lists the simulated personas`.
- [ ] 2.2 Change `.claude/skills/ship-issue/wt.sh` so `new` and `resetdb` run `migration:run` then `db:seed` in the worktree (`resetdb` leaves the database empty when no worktree exists), and update its header comment. Verify: `wt.sh resetdb 37` ends with a seeded database (9 personas), and `bash -n` passes.

## 3. Scenario e2e tests (`apps/api/test/platform-staff-identity.e2e-spec.ts`)

- [ ] 3.1 Add a throwaway-database helper per design.md "Tests" (create `<db>_fresh`, open a `DataSource`, run migrations, always destroy and drop).
- [ ] 3.2 Add the e2e test `Migrations alone create no personas or tenant`. Verify: `staff_users`, `tenants` and `loan_products` are empty.
- [ ] 3.3 Add the e2e test `Removing demo personas leaves other tenants unchanged`. Verify: after `RemoveDemoSeedRows.up`, the nine personas and the Phase 1 tenant are gone, and the other tenant and its user remain.
- [ ] 3.4 Add the e2e test `Demo seed in production writes no personas or tenant`. Verify: `seedDemoData` rejects, and the `staff_users` and `tenants` counts are unchanged.
- [ ] 3.5 Run the existing tests `Seeded personas are listed` and `Demo seed runs again without duplicates`, unchanged. Verify: they pass with the personas coming from the seed.

## 4. Docs

- [ ] 4.1 Write `docs/adr/0008-demo-data-in-db-seed.md` with rules R1–R3 per design.md "ADR-0008 rules", in the format of the existing ADRs.
- [ ] 4.2 In AGENTS.md, drop "(#37 moves the older persona and tenant seeds)" from the `db:seed` line.
