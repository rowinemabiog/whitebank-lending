## Why

Synthetic demo data must never reach production (PRD 9.5). #11 added `db:seed` (`apps/api/src/db/seed.ts`), which refuses `NODE_ENV=production` and is safe to run again, for the demo `PL` product. The nine staff personas (`LND-PLT-001`) and the fictional Phase 1 tenant are still created by migrations (`SeedStaffPersonas`, `SeedPhase1Tenant`), so every `migration:run`, production included, creates them (#37).

## What Changes

- `seedDemoData` also creates the Phase 1 tenant and the nine prototype personas. It still refuses production, and running it again is still safe.
- A new migration deletes the nine personas (Phase 1 tenant + username) and the Phase 1 tenant row in every environment, production included. The merged seed migrations stay as they are (merged migrations are never edited). After `migration:run` alone, a database holds no personas and no demo tenant; `db:seed` recreates them outside production.
- New ADR-0008: migrations carry schema and real reference data only (for example, the Philippine holiday calendar). Synthetic demo data goes in `db:seed`.
- The Playwright `webServer` runs the seed after migrations. `wt.sh new` and `wt.sh resetdb` run `migration:run` then `db:seed` in the worktree.
- AGENTS.md drops its "#37 moves the older seeds" note.

Out of scope: real tenant onboarding, production identity (SSO), and the holiday calendar seed (real reference data, so it stays a migration).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `platform-staff-identity`: the personas and the Phase 1 tenant come from the demo seed only, not from migrations, and the demo seed writes none of them in production.

## Impact

- Nest modules: none change at runtime. `apps/api/src/db/` changes (seed and a new migration). `platform` is the owning module, since the personas belong to staff identity.
- Tests: `apps/api/test/platform-staff-identity.e2e-spec.ts` (new Scenarios); `apps/staff/playwright.config.ts`.
- Tooling and docs: `.claude/skills/ship-issue/wt.sh`, `docs/adr/0008-demo-data-in-db-seed.md`, AGENTS.md.
- No API contract change, no new dependency.
- Existing dev and test databases lose the persona and tenant rows, and their open staff sessions, at the next `migration:run`, until `db:seed` runs. Tests run both automatically.
