# Tasks

## 1. Schema, seed and test wiring

- [x] 1.1 Create `apps/api/src/platform/` with `holiday.entity.ts` (`holidays`: `tenant_id uuid`, `date date`, `name text`, all `NOT NULL`, primary key `(tenant_id, date)`) and `platform.module.ts` (`TypeOrmModule.forFeature([Holiday])`, plus a `TENANT_ID` factory provider that throws at bootstrap unless `process.env.TENANT_ID` is a UUID). Import `PlatformModule` in `app.module.ts`. Verify: `pnpm typecheck` passes.
- [x] 1.2 Add `TENANT_ID=00000000-0000-4000-8000-000000000001` to `apps/api/.env.example`, the local `apps/api/.env` and the `env` block of `.github/workflows/ci.yml`. Verify: the API boots with it and refuses to boot with it unset.
- [x] 1.3 Generate `CreateHolidays` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateHolidays`. Verify: `migration:run` then `\d holidays` in psql shows the three `NOT NULL` columns and the composite primary key.
- [x] 1.4 Hand-write `SeedPhilippineHolidays2026And2027` inserting exactly the 38 dates in design.md "Seed data" under the synthetic tenant, with `down` deleting those rows. Verify: after `migration:run`, the synthetic tenant has 20 rows in 2026 and 18 in 2027. `migration:revert` removes them, then run again.
- [x] 1.5 Add `test/global-setup.ts` (runs pending migrations with the default `DataSource`) and set it as Jest `globalSetup` in `apps/api/package.json`. Verify: on an empty database (`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`), `pnpm --filter @whitebank-lending/api test` passes the existing suite.
- [x] 1.6 Add `pnpm --filter @whitebank-lending/api migration:run` (apply migrations to the dev database) to AGENTS.md "Commands". Verify: the documented command runs as written.

## 2. API contract and input validation

- [x] 2.1 In `calendar.controller.ts`, add `BusinessDayQueryDto` (`from`, `days` with the validation in design.md) and `BusinessDayDto`, and `GET calendar/business-day` (tag `calendar`) documenting 200, 400 and 422 with explicit `@nestjs/swagger` decorators. The route calls `BusinessDaysService.addBusinessDays`, declared in `business-days.service.ts` and exported from `PlatformModule`. Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the `openapi.json is up to date` test passes and the diff adds only the new path and schemas.
- [x] 2.2 In `apps/api/test/platform-business-days.e2e-spec.ts`, add the e2e test `Invalid date is rejected`: `from=2026-02-30` and `from=2026-03-06T10:00:00+08:00` each return 400 `application/problem+json`. Verify: it passes.
- [x] 2.3 Add the e2e test `Invalid days is rejected`: `days=-1`, `days=366` and `days=1.5` each return 400 `application/problem+json`. Verify: it passes.
- [x] 2.4 Extend the e2e test `Invalid date is rejected` with a request that omits `from`, and rename `Days outside 0 to 365 is rejected` to `Invalid days is rejected` and extend it with a request that omits `days`; each returns 400 `application/problem+json`. Verify: both pass.

## 3. Business-day calculation

- [x] 3.1 Implement `addBusinessDays(from, days)` per design.md "Algorithm": one query for years `Y(from)` to `Y(from)+2` with dates as text, UTC-only stepping, a 422 when a year has no holidays. Verify: the tests in 3.2 to 3.9 pass.
- [x] 3.2 Add the e2e test `Weekend is skipped` (requesting tenant per design.md "Test isolation", one 2026 holiday outside the week). Verify: Friday 2026-03-06 + 1 returns 2026-03-09.
- [x] 3.3 Add the e2e test `Holiday is skipped`. Verify: with a holiday on 2026-03-09, Friday 2026-03-06 + 1 returns 2026-03-10.
- [x] 3.4 Add the e2e test `Another tenant's holiday is ignored`. Verify: with a second tenant's holiday on 2026-03-09, Friday 2026-03-06 + 1 returns 2026-03-09.
- [x] 3.5 Add the e2e test `Several business days are counted`. Verify: Thursday 2026-03-05 + 3 returns 2026-03-10.
- [x] 3.6 Add the e2e test `Zero days on a business day returns the same day`. Verify: Friday 2026-03-06 + 0 returns 2026-03-06.
- [x] 3.7 Add the e2e test `Zero days on a non-business day rolls forward`. Verify: Saturday 2026-03-07 + 0 returns 2026-03-09.
- [x] 3.8 Add the e2e test `Year without a loaded calendar is rejected`. Verify: with 2026 holidays only, Monday 2026-12-28 + 5 returns 422 problem details whose `detail` contains `2027`.
- [x] 3.9 Add the e2e test `Another tenant's calendar does not count as loaded`. Verify: with requesting-tenant holidays in 2026 only and a second tenant's holiday in 2027, Monday 2026-12-28 + 5 returns 422 whose `detail` contains `2027`.

## 4. Integration check

- [x] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test --force` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- `/spec-review`, then a manual walk through every Scenario against `pnpm dev` (after `migration:run`), then the project `/code-review` in a fresh subagent. Repeat until each is clean.
- `/openspec-archive-change`, then check what changed in `openspec/specs/`.
- Push and open the PR (`Closes #1`) after the user approves the draft.
