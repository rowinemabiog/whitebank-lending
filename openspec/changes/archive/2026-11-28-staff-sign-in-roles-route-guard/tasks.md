# Tasks

## 1. Schema, seed and config

- [x] 1.1 Add `apps/api/src/platform/staff-identity.entity.ts` with `StaffUser` and `StaffSession` per design.md "Tables" (including the `roles` `@Check` and the FK with `ON DELETE CASCADE`), and register both in `PlatformModule`'s `TypeOrmModule.forFeature`. Verify: `pnpm --filter @whitebank-lending/api typecheck` passes.
- [x] 1.2 Generate `CreateStaffIdentity` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateStaffIdentity`. Verify: after `migration:run`, `\d staff_users` and `\d staff_sessions` show the columns, the unique username, the check constraint and the FK.
- [x] 1.3 Hand-write `SeedStaffPersonas` inserting the nine personas per design.md "Roles and seed", with `down` deleting them. Verify: after `migration:run` there are 9 rows under tenant `00000000-0000-4000-8000-000000000001` and `opssup` has roles `{ops,opssup}`; `migration:revert` removes them, then run again.
- [x] 1.4 Add `IDENTITY_MODE=simulated` to `apps/api/.env.example` and the local `apps/api/.env`; remove `TENANT_ID` from `apps/api/.env.example`, the local `apps/api/.env`, `.github/workflows/ci.yml` and the `test` env list in `turbo.json`. Verify: `git grep -n TENANT_ID -- ':!openspec' ':!docs'` finds only the seed migrations' constants once group 3 is done.

## 2. Contract: decorators, guard, DTOs, OpenAPI

- [x] 2.1 Add `apps/api/src/platform/auth.ts` with `STAFF_ROLES`, `StaffRole`, `StaffPrincipal`, `Public()`, `Roles()` (with the Swagger decorators per design.md "Guard"), `CurrentStaff()`, `hashToken()` and `StaffAuthGuard` implementing steps 1–6 of design.md "Guard". Register it as `APP_GUARD` in `PlatformModule` and export the decorators, `STAFF_ROLES`, `StaffRole` and `StaffPrincipal` from `platform/index.ts`. Verify: typecheck and lint pass.
- [x] 2.2 Add `apps/api/src/platform/auth.controller.ts` with `AuthController` (`GET auth/simulated-users`, `POST auth/sessions`, `DELETE auth/sessions/current`) and `MeController` (`GET me`), their DTOs and explicit Swagger decorators (tag `auth`), per design.md "Tokens and sessions". Mark health, simulated-users and sign-in `@Public()`. Verify: typecheck passes.
- [x] 2.3 Add `addBearerAuth()` to `buildOpenApi` and regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the `openapi.json is up to date` test passes; the diff adds the four routes, the bearer scheme and 401/403 on the calendar route, and nothing else.

## 3. Tenant from the signed-in user

- [x] 3.1 Remove the `TENANT_ID` provider from `PlatformModule`; change `BusinessDaysService.addBusinessDays` to `(tenantId, from, days)`; put `@Roles(...STAFF_ROLES)` on `CalendarController` and pass `@CurrentStaff().tenantId`. Verify: typecheck passes.
- [x] 3.2 Change `apps/api/test/platform-business-days.e2e-spec.ts` to set `IDENTITY_MODE=simulated`, insert a user of the test tenant, sign in and send its token on every request, instead of setting `TENANT_ID`. Verify: all ten existing business-days tests pass unchanged in name and assertion.

## 4. Scenario e2e tests (`apps/api/test/platform-staff-identity.e2e-spec.ts`)

- [x] 4.1 Set up the suite per design.md "Tests": `IDENTITY_MODE` and `NODE_ENV` handling, per-test random tenant users with cleanup, a sign-in helper, the probe controller and a problem-details assertion.
- [x] 4.2 Add the e2e test `Simulated sign-in returns a token and roles`. Verify: signing in as `opssup` returns 201 with a token, `expiresAt` within a minute of now + 8 hours, and roles `ops`, `opssup`.
- [x] 4.3 Add the e2e test `Sign-in is refused when the identity mode is not simulated`. Verify: with `IDENTITY_MODE` unset, signing in as `ops` returns 403 problem details.
- [x] 4.4 Add the e2e test `Sign-in is refused in production`. Verify: with `NODE_ENV=production`, signing in as `ops` returns 403 problem details.
- [x] 4.5 Add the e2e test `Unknown user is rejected`. Verify: signing in as `nobody` returns 401 problem details.
- [x] 4.6 Add the e2e test `Seeded personas are listed`. Verify: the list contains the nine seeded usernames, each with a display name and title.
- [x] 4.7 Add the e2e test `Simulated user list is refused when the identity mode is not simulated`. Verify: 403 problem details.
- [x] 4.8 Add the e2e test `Missing token is rejected`. Verify: `GET /v1/me` without a token returns 401 problem details with `WWW-Authenticate: Bearer`.
- [x] 4.9 Add the e2e test `Expired token is rejected`. Verify: after moving the session's `expires_at` into the past, `GET /v1/me` returns 401 problem details.
- [x] 4.10 Add the e2e test `Health check needs no token`. Verify: `GET /v1/health` without a token returns 200.
- [x] 4.11 Add the e2e test `Signed-out token is rejected`. Verify: `DELETE /v1/auth/sessions/current` returns 204, then `GET /v1/me` with that token returns 401 problem details.
- [x] 4.12 Add the e2e test `Profile is returned`. Verify: as `approver`, `GET /v1/me` returns 200 `{ username: 'approver', displayName: 'Rina Aquino', title: 'Approver', unit, roles: ['approver'] }`.
- [x] 4.13 Add the e2e test `Role outside the route's list is refused`. Verify: a `branch` user calling `GET probe/ops` gets 403 problem details.
- [x] 4.14 Add the e2e test `Role in the route's list is allowed`. Verify: an `ops`+`opssup` user calling `GET probe/ops` gets 200.
- [x] 4.15 Add the e2e test `Route without roles is refused`. Verify: a user holding all nine roles calling `GET probe/none` gets 403 problem details.
- [x] 4.16 Add the e2e test `Compliance can read any staff route`. Verify: a `compliance` user calling `GET probe/ops` gets 200.
- [x] 4.17 Add the e2e test `Compliance cannot change data outside its routes`. Verify: a `compliance` user calling `POST probe/ops` gets 403 problem details.
- [x] 4.18 Add the e2e test `Compliance can act on routes that name it`. Verify: a `compliance` user calling `POST probe/compliance` gets 201.
- [x] 4.19 Add the e2e test `Another tenant's user sees none of this tenant's holidays`. Verify: with this tenant's holiday on 2026-03-09 and a signed-in user of another tenant holding a 2026 holiday elsewhere, Friday 2026-03-06 + 1 returns 2026-03-09.

## 5. Docs

- [x] 5.1 Add `docs/adr/0006-simulated-staff-identity.md`: simulated identity allowed only when `IDENTITY_MODE=simulated` and not production; real data never outside production; the three identity queries that do not filter by tenant (username sign-in lookup, session lookup by token hash, the simulated-user list) as the only exceptions to ADR-0002 R1; deny-by-default roles and compliance read-only; SSO replaces only the sign-in endpoint. Verify: it follows the existing ADR format (Status, Context, Decision with R-numbers, Consequences).
- [x] 5.2 In `docs/setup-decisions.md`, narrow the deferred "Staff auth via backoffice identity" row to SSO and MFA and point to ADR-0006. Verify: `pnpm format:check` passes.

## 6. Integration check

- [x] 6.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test --force` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
