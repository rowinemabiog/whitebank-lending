# Design

## Context

`apps/api` has one controller (`health`), no Nest feature module, no entity and no migration. Nothing runs migrations today: not Jest, not CI, not app start. `dataSourceOptions` (`src/db/data-source.ts`) already globs `src/db/migrations/*` and `**/*.entity.*`. There is no auth, so no request-scoped tenant (see proposal.md, "Tenant context"). Requirements are in `specs/platform-business-days/spec.md`.

## Goals / Non-Goals

**Goals:**

- Business-day results that never shift by a day, whatever the server's timezone.
- One place that knows the requesting tenant, so `LND-PLT-001` changes only that place.
- An exported service that later modules (SLAs, due dates) call directly, per ADR-0001 R2.

**Non-Goals:**

- Caching holidays. Each request reads at most three years of one tenant's rows, a few dozen at most.
- A production migration-run strategy (on boot vs. a deploy step). That's decided with the first deployment, not here.

## Decisions

### Module layout: `apps/api/src/platform/`

| File                       | Holds                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `platform.module.ts`       | `TypeOrmModule.forFeature([Holiday])`, the `TENANT_ID` provider, exports `BusinessDaysService`          |
| `holiday.entity.ts`        | `Holiday`                                                                                               |
| `business-days.service.ts` | `addBusinessDays(from, days)`                                                                           |
| `calendar.controller.ts`   | `GET calendar/business-day`, plus its query and response DTOs (as `health.controller.ts` keeps its DTO) |

The service is separate from the controller because other modules will import it. An alternative was a `calendar` module, but ADR-0001 and the AGENTS.md module table map `LND-PLT-*` to `platform`.

### Table: `holidays (tenant_id uuid, date date, name text)`, primary key `(tenant_id, date)`

The composite primary key is the uniqueness rule and also the index the lookup uses. A surrogate `id` would add a column nothing reads. All three columns are `NOT NULL`. There is no regular-vs-special type column, because the API treats both the same.

### Tenant: a `TENANT_ID` injection token, built from `process.env.TENANT_ID` at startup

A factory provider in `PlatformModule` reads the env var once, throws at bootstrap if it's missing or not a UUID (class-validator `isUUID`), and is injected into the service. When auth lands, the provider becomes request-scoped and reads the identity, and nothing else changes. Alternatives: reading `process.env` in the service (scatters the assumption, untestable), or a header (rejected in explore: an unchecked trust boundary).

### Dates stay `YYYY-MM-DD` strings end to end

node-postgres parses a `date` column into a JS `Date` at **local** midnight, so on a non-UTC host a holiday moves to the previous day. Holidays therefore leave Postgres as text (`to_char(date, 'YYYY-MM-DD')`) and land in a `Set<string>`. Stepping a day uses `Date.UTC` + `getUTCDay()` + `toISOString().slice(0, 10)` on the string, never local `Date` parsing. No date library: about five lines of standard library cover it.

### Algorithm

1. Load the tenant's holidays for the calendar years `Y(from)` through `Y(from) + 2` in one query. 365 business days is at most ~540 calendar days, so a calculation never spans more than three years. That bound goes in a `ponytail:` comment.
2. Start at `from`. When `days = 0` and `from` is a business day, return it. Otherwise step one day at a time, counting business days, until the count reaches `max(days, 1)`.
3. Each time the walk enters a year (including `Y(from)`), throw `UnprocessableEntityException('Holiday calendar not loaded for <year>')` if the loaded set has no date in that year. `ProblemDetailsFilter` turns it into a 422 with that `detail`.

### Validation (query DTO, existing global `ValidationPipe`)

- `from`: `@Matches(/^\d{4}-\d{2}-\d{2}$/)` (rejects datetimes) and `@IsISO8601({ strict: true })` (rejects 2026-02-30).
- `days`: `@Transform` converts only a string of digits to a number and leaves anything else as is, then `@IsInt() @Min(0) @Max(365)`. This avoids `@Type(() => Number)`, which turns `days=` into `0` and would accept an empty value.
- Every property has an explicit `@ApiProperty` (ADR-0004 R3). The response is `BusinessDayDto { date: string }` (format `date`). The route documents 200, 400 and 422.

### Migrations: one generated, one hand-written

1. `CreateHolidays`: from `migration:generate` against the entity.
2. `SeedPhilippineHolidays2026And2027`: hand-written `INSERT`s of the "Seed data" table under the synthetic tenant `00000000-0000-4000-8000-000000000001`, with `down` deleting exactly those rows. Each later year adds a new seed migration in the same shape, and merged migrations are never edited.

### Running migrations in tests: a Jest `globalSetup`

`test/global-setup.ts` initializes the existing default `DataSource`, runs pending migrations and closes it, once before all suites. That covers local runs and CI, because CI's only DB step is `pnpm turbo run … test`. The alternative `migrationsRun: true` would also run migrations on production boot, which is a deployment decision this change shouldn't make. For dev, `pnpm --filter @whitebank-lending/api migration:run` (the script already exists) gets a line in AGENTS.md "Commands".

### Test isolation

Each e2e test sets `process.env.TENANT_ID` to a fresh `randomUUID()` before creating the app, inserts only the holidays its Scenario's GIVEN names (for the requesting tenant and, where needed, a second random tenant), and deletes both tenants' rows in `afterEach`. The seeded tenant is never touched, so the seed can change without breaking a test. `apps/api/.env.example` and the CI `env` block gain `TENANT_ID=00000000-0000-4000-8000-000000000001`.

## Seed data: Philippine public holidays

Nationwide regular holidays and special non-working days only. Special **working** days (EDSA, Feb 25) are business days and are not seeded. Regional and local declarations (e.g. Proc. 1447, NCR-only ASEAN Summit days 2026-11-16 to 18) are out of scope. Texts were read on LawPhil, because the Official Gazette and PCO block automated reads:

- 2026: Proc. 1006 (s. 2025), Proc. 1189 (Eid'l Fitr), Proc. 1264 (Eid'l Adha). https://lawphil.net/executive/proc/proc2025/proc_1006_2025.html, https://lawphil.net/executive/proc/proc2026/proc_1189_2026.html, https://lawphil.net/executive/proc/proc2026/proc_1264_2026.html
- 2027: Proc. 1427 (s. 2026). https://lawphil.net/executive/proc/proc2026/proc_1427_2026.html. **Eid'l Fitr and Eid'l Adha 2027 are not proclaimed yet** (Proc. 1427 §2). A later migration adds them. In LawPhil's copy, Feb 6, Mar 27, Nov 2 and Dec 24 sit under a garbled "Special (Working) Day" heading, but the proclamation's WHEREAS clauses declare each a special non-working day, so they are seeded as holidays.

| 2026 (20)                   | 2027 (18)                   |
| --------------------------- | --------------------------- |
| 01-01 New Year's Day        | 01-01 New Year's Day        |
| 02-17 Chinese New Year      | 02-06 Chinese New Year      |
| 03-20 Eid'l Fitr            | 03-25 Maundy Thursday       |
| 04-02 Maundy Thursday       | 03-26 Good Friday           |
| 04-03 Good Friday           | 03-27 Black Saturday        |
| 04-04 Black Saturday        | 04-09 Araw ng Kagitingan    |
| 04-09 Araw ng Kagitingan    | 05-01 Labor Day             |
| 05-01 Labor Day             | 06-12 Independence Day      |
| 05-27 Eid'l Adha            | 08-21 Ninoy Aquino Day      |
| 06-12 Independence Day      | 08-30 National Heroes Day   |
| 08-21 Ninoy Aquino Day      | 11-01 All Saints' Day       |
| 08-31 National Heroes Day   | 11-02 All Souls' Day        |
| 11-01 All Saints' Day       | 11-30 Bonifacio Day         |
| 11-02 All Souls' Day        | 12-08 Immaculate Conception |
| 11-30 Bonifacio Day         | 12-24 Christmas Eve         |
| 12-08 Immaculate Conception | 12-25 Christmas Day         |
| 12-24 Christmas Eve         | 12-30 Rizal Day             |
| 12-25 Christmas Day         | 12-31 Last Day of the Year  |
| 12-30 Rizal Day             |                             |
| 12-31 Last Day of the Year  |                             |

Holidays that fall on a weekend (2026-04-04, 2026-11-01, 2027-02-06, …) are seeded anyway: the calendar records what was proclaimed, and the weekend rule skips them either way.

## Risks / Trade-offs

- [A year counts as "loaded" if it has at least one holiday, which is a proxy] → No PH year has zero public holidays. A partly loaded year is not detected, and 2027 ships that way: its two Eid holidays aren't proclaimed yet, so a 2027 date computed before they're added can land on an Eid. Accepted by the user over refusing all 2027 dates until about March 2027. Mitigation: a follow-up migration adds the 2027 Eids when proclaimed, and each yearly seed is reviewed against its proclamation.
- [A holiday proclaimed or moved mid-year changes results already handed out] → Out of scope for the read side. Consumers store the dates they computed, and recomputation policy belongs to each SLA owner.
- [Env-based tenant ignores who is calling] → Correct for Phase 1 (one bank per deployment). It's replaced by `LND-PLT-001`, and the provider is the only place that changes.
- [`TENANT_ID` missing in an environment stops the API at boot] → That's intended (fail fast, like `DATABASE_URL`). It's added to `.env.example` and CI in this change.

## Migration Plan

Deploy runs `migration:run` (creates and seeds `holidays`), then starts the API with `TENANT_ID` set. Rollback: `migration:revert` twice. The endpoint is new, so nothing depends on it yet.
