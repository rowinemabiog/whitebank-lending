# ADR-0008: Demo data lives in db:seed, never in migrations

Status: Accepted (2026-11-28).

## Context

Every environment outside production holds synthetic data only, and production holds none of it (PRD 9.5). Migrations run everywhere, production included. The first features seeded the nine staff personas (`SeedStaffPersonas`) and the fictional Phase 1 tenant (`SeedPhase1Tenant`) through migrations, so every `migration:run` created them. #11 added `db:seed` (`apps/api/src/db/seed.ts`) for the demo product. Merged migrations are never edited (AGENTS.md).

## Decision

- R1: Migrations carry schema and real reference data only, for example the Philippine holiday calendar.
- R2: Synthetic demo data (tenants, staff personas, products, cases, anything fictional) goes in `seedDemoData`. It refuses `NODE_ENV=production` before writing anything, and it is safe to run again (`ON CONFLICT DO NOTHING`). Jest's global setup, the Playwright `webServer` and `wt.sh new`/`resetdb` run it after the migrations.
- R3: `SeedStaffPersonas` and `SeedPhase1Tenant` stay as they are. `RemoveDemoSeedRows` deletes their rows in every environment: the nine personas (Phase 1 tenant + username) and the Phase 1 tenant row. Its `down` does nothing, because restoring them would put demo data back through a migration. The holiday seed is real reference data but is keyed to the Phase 1 tenant id. It stays until real tenant onboarding replaces it.

## Consequences

After `migration:run` alone, a database holds no personas, no demo tenant, no products and no cases. Developers run `db:seed` after `migration:run`, and their open staff sessions end the first time `RemoveDemoSeedRows` runs. An api configured with `CHANNEL_CLIENT_TENANT_ID` (the `.env.example` default is the Phase 1 tenant) refuses to start until `db:seed` has run, because ADR-0007 R2 requires that tenant to exist. Production must name a real onboarded tenant. `apps/api/test/platform-staff-identity.e2e-spec.ts` migrates a throwaway database and fails if any migration creates staff users or tenants again.
