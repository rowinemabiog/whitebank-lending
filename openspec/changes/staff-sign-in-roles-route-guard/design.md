# Design

## Context

`apps/api` has two modules, `platform` (business days) and `integration-hub`. Every route is anonymous. The requesting tenant is a `TENANT_ID` env var injected into `BusinessDaysService` by a factory provider in `platform.module.ts`. The only global guard is `ThrottlerGuard` (`app.module.ts`). Errors leave only through `ProblemDetailsFilter`, which keeps headers already set on the response. The staff app (#8) is being planned in parallel and consumes this change's contract: the persona list, sign-in, sign-out and `/me`. Requirements are in `specs/platform-staff-identity/spec.md`. Every decision below was settled in the #7 grill.

## Goals / Non-Goals

**Goals:**

- Every staff route knows the caller, their roles and their tenant, and later modules protect a route with one decorator.
- Segregation of duties starts from role design: deny by default, compliance read-only.
- The simulated sign-in can be swapped for backoffice SSO without touching the guard, the decorators or any route.

**Non-Goals:**

- SSO, MFA, user and role admin, attribute rules, maker-checker, channel clients (#10). See proposal "Out of scope".

## Decisions

### Files

| File                                                              | Holds                                                                                                                                                          |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/platform/staff-identity.entity.ts`                  | `StaffUser` and `StaffSession` entities                                                                                                                        |
| `apps/api/src/platform/auth.ts`                                   | `STAFF_ROLES`, `StaffRole`, `StaffPrincipal`, `Public()`, `Roles()`, `CurrentStaff()`, `StaffAuthGuard`, `hashToken()`                                         |
| `apps/api/src/platform/auth.controller.ts`                        | `AuthController` (`auth/simulated-users`, `auth/sessions`, `auth/sessions/current`), `MeController` (`me`) and their DTOs                                      |
| `apps/api/src/platform/platform.module.ts`                        | Registers the entities, controllers and `StaffAuthGuard` as `APP_GUARD`; drops the `TENANT_ID` provider                                                        |
| `apps/api/src/platform/index.ts`                                  | Also exports `Public`, `Roles`, `CurrentStaff`, `STAFF_ROLES`, `StaffRole`, `StaffPrincipal`                                                                   |
| `apps/api/src/platform/business-days.service.ts`                  | `addBusinessDays(tenantId, from, days)`                                                                                                                        |
| `apps/api/src/platform/calendar.controller.ts`                    | `@Roles(...STAFF_ROLES)` on the controller; passes `@CurrentStaff().tenantId`                                                                                  |
| `apps/api/src/health.controller.ts`                               | `@Public()`                                                                                                                                                    |
| `apps/api/src/configure-app.ts`                                   | `addBearerAuth()` in `buildOpenApi`                                                                                                                            |
| `apps/api/src/db/data-source.ts`                                  | `uuidExtension: 'pgcrypto'`, `installExtensions: false`: generated uuids default to built-in `gen_random_uuid()` with no schema drift and no extension install |
| `apps/api/src/db/migrations/<ts>-CreateStaffIdentity.ts`          | Generated: both tables                                                                                                                                         |
| `apps/api/src/db/migrations/<ts>-SeedStaffPersonas.ts`            | Hand-written: the nine personas                                                                                                                                |
| `apps/api/test/platform-staff-identity.e2e-spec.ts`               | One test per Scenario, plus a test-only probe controller                                                                                                       |
| `apps/api/test/platform-business-days.e2e-spec.ts`                | Signs in a user of the test tenant instead of setting `TENANT_ID`                                                                                              |
| `apps/api/test/platform-domain-events.e2e-spec.ts`                | `@Public()` on its test-only publisher route, now that routes are deny by default                                                                              |
| `apps/api/.env.example`, `.github/workflows/ci.yml`, `turbo.json` | Add `IDENTITY_MODE=simulated` to `.env.example`; remove `TENANT_ID` from all three                                                                             |
| `docs/adr/0006-simulated-staff-identity.md`                       | New ADR                                                                                                                                                        |
| `docs/setup-decisions.md`                                         | The deferred "Staff auth" row points to ADR-0006 and narrows to SSO and MFA                                                                                    |

### Tables

`staff_users`:

| Column         | Type     | Notes                                                                                                   |
| -------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `id`           | `uuid`   | PK, `gen_random_uuid()`                                                                                 |
| `tenant_id`    | `uuid`   | `NOT NULL`                                                                                              |
| `username`     | `text`   | `NOT NULL`, unique across all tenants                                                                   |
| `display_name` | `text`   | `NOT NULL`                                                                                              |
| `title`        | `text`   | `NOT NULL`                                                                                              |
| `unit`         | `text`   | `NOT NULL`                                                                                              |
| `roles`        | `text[]` | `NOT NULL`, `CHECK (cardinality(roles) > 0 AND roles <@ ARRAY[<the nine role keys>])` (entity `@Check`) |

`staff_sessions`:

| Column          | Type          | Notes                                                  |
| --------------- | ------------- | ------------------------------------------------------ |
| `token_hash`    | `text`        | PK, SHA-256 of the token, hex                          |
| `tenant_id`     | `uuid`        | `NOT NULL`, copied from the user                       |
| `staff_user_id` | `uuid`        | `NOT NULL`, FK → `staff_users(id)` `ON DELETE CASCADE` |
| `expires_at`    | `timestamptz` | `NOT NULL`, sign-in time + 8 hours                     |
| `created_at`    | `timestamptz` | `NOT NULL DEFAULT now()`                               |

### Roles and seed

`STAFF_ROLES = ['branch','officer','approver','ops','opssup','collections','risk','compliance','admin'] as const`, the prototype `ALL` list. The seed inserts one user per prototype `USERS` entry under tenant `00000000-0000-4000-8000-000000000001`. Username is the `USERS` key, and `display_name`, `title` and `unit` come from `USERS`. Roles are `[key]`, except `opssup`, which gets `['ops','opssup']` (prototype `base:'ops'`). `down` deletes those nine usernames.

### Tokens and sessions

- Token: `randomBytes(32).toString('base64url')`. Only `hashToken(token)` = SHA-256 hex is stored. The token is returned once and never logged.
- Sign-in: `IDENTITY_MODE === 'simulated' && NODE_ENV !== 'production'`, read from `process.env` on each request, or 403 `Simulated sign-in is disabled`. Then look up the user by username: a miss is 401 `Unknown user`. Insert the session with `expires_at = now + 8h`. Respond 201 `{ token, expiresAt, roles }`.
- `GET auth/simulated-users`: same mode check, then `{ username, displayName, title }[]` ordered by username.
- Sign-out deletes the caller's session row (204).
- Body DTO: `username` is a non-empty string of at most 64 characters (class-validator).

### Guard (`StaffAuthGuard`, global)

1. The route or its controller is `@Public()` → allow.
2. No `Authorization: Bearer <token>` header → 401.
3. Load the session joined to its user where `token_hash = hashToken(token)` and `expires_at > now()`. None → 401. Every 401 sets `WWW-Authenticate: Bearer` on the response before throwing.
4. Set `req.staff: StaffPrincipal = { userId, tenantId, username, roles, tokenHash }`.
5. `allowed = reflector.getAllAndOverride(ROLES_KEY, [handler, class])`. Empty or missing → 403.
6. The user holds a role in `allowed` → allow. Otherwise the user holds `compliance` and the method is GET → allow. Otherwise → 403.

`Roles(...roles)` is `applyDecorators(SetMetadata(ROLES_KEY, roles), ApiBearerAuth(), ApiUnauthorizedResponse(...), ApiForbiddenResponse(...))`, so every protected route is documented with no extra decorators. Sign-out and `/me` use `@Roles(...STAFF_ROLES)`. `CurrentStaff()` is a `createParamDecorator` that returns `req.staff`.

The guard is registered as `APP_GUARD` inside `PlatformModule`, so it reaches the session repository without exporting it. Its order relative to the throttler (registered in `app.module.ts`) is not guaranteed and does not matter: sign-in takes no password, so there is nothing to brute-force.

### Tests

- Tests set `process.env.IDENTITY_MODE = 'simulated'` in `beforeEach` and restore `NODE_ENV` afterwards. The production Scenario sets `NODE_ENV = 'production'` for that request only.
- Users for a Scenario are inserted for a fresh random tenant with unique usernames (`u-<uuid>`) and removed in `afterEach`. The Scenarios that name a seeded persona use the seed.
- Expired token: sign in, then `UPDATE staff_sessions SET expires_at = now() - interval '1 second'` for that token's hash.
- Role Scenarios use a probe controller declared in the test file (`GET/POST probe/ops` with `@Roles('ops')`, `POST probe/compliance` with `@Roles('ops','compliance')`, `GET probe/none` with no `@Roles`). It is passed to `Test.createTestingModule({ imports: [AppModule], controllers: [Probe] })`, so `openapi.json` never sees it.

## Decisions

- **Simulated sign-in until backoffice SSO, including shared UAT.** All data is synthetic. ADR-0006 records it, and production refuses it.
- **Refusal is a 403 at the endpoint, with no boot failure.** It fails safe: production with simulated mode set signs nobody in. The acceptance criterion tests the endpoint directly.
- **Globally unique username; body `{ username }`.** The tenant is found from the user. SSO will take the tenant from the identity provider, so a tenant field in the body would be thrown away later.
- **Usernames are the prototype role keys.** Short, easy to use in Swagger, and they match `USERS`.
- **Roles are a `text[]` of fixed keys; the supervisor holds `ops` and `opssup`.** There is no user or role admin yet. The DB `CHECK` keeps unknown keys out.
- **Seed under the synthetic Phase 1 tenant used by the holidays.**
- **Deny by default.** A route without `@Roles()` gets 403, so a forgotten decorator fails that feature's own tests instead of shipping open to every role.
- **Compliance reads every protected route and acts only where named.** This matches PRD "read-only access to every screen, plus the Compliance section", and leaves room for #25's AML review actions.
- **Opaque token, SHA-256 at rest, fixed 8-hour expiry, no cleanup job.** 8 hours is one shift. A leaked database row is not a usable token.
- **Server-side sign-out endpoint.** Clearing #8's cookie alone would leave a copied token valid for up to 8 hours.
- **Public persona list endpoint.** The staff sign-in page reads the seed instead of keeping its own copy.
- **`/me` returns `{ username, displayName, title, unit, roles }`.** The landing page is #8's UI logic. The tenant name waits for tenant configuration.
- **Explicit `tenantId` argument from `@CurrentStaff()`.** The tenant source stays visible and needs no request-scoped DI.
- **Identity lives in `platform`; decorators are exported from `platform/index.ts`.** `LND-PLT-001` is a platform requirement, and the boundary lint allows imports through `index.ts`.
- **401 for unknown user or bad token (with `WWW-Authenticate: Bearer`), 403 for role mismatch.**
- **Bearer security scheme in OpenAPI, attached by `Roles()`.** Swagger UI's Authorize button works, and #8's generated client sees which routes need a token.

## Rejected

- **Boot failure when `IDENTITY_MODE=simulated` in production:** not needed because the endpoint refuses. A boot failure would add a second path for the same rule.
- **`tenantId` in the sign-in body:** throwaway once SSO supplies the tenant.
- **Readable usernames (`grace.lim`):** no benefit over the role keys for synthetic personas.
- **A roles table:** comes with role administration.
- **Routes without `@Roles()` open to any signed-in user:** a forgotten decorator would expose a route to every role.
- **Compliance limited to GET everywhere:** would block compliance actions in the Compliance section (F6 step 04, #25).
- **Listing `compliance` in every GET's `@Roles()`:** repeats the NAV lists for no gain.
- **JWT or Passport:** stateless tokens can't be signed out server-side, and Passport adds a dependency for a 30-line guard.
- **Sliding expiry, refresh tokens, a cleanup job:** no consumer needs them yet.
- **#8 hard-codes the persona list:** it would drift from the seed.
- **Tenant name in `/me`:** no tenant configuration exists.
- **Request-scoped `TENANT_ID` provider:** request scope spreads to every dependent provider and hides where the tenant comes from.
- **An `auth` or `identity` Nest module:** ADR-0001 maps PLT to `platform`.

## Risks / Trade-offs

- [Simulated sign-in left enabled on an environment holding real data] → Refused when `NODE_ENV=production`. ADR-0006 forbids real data outside production (PRD 9.5).
- [Every request costs one indexed query for the session] → Fine at Phase 1 volumes. Add a short in-memory cache if profiling shows it matters.
- [Expired session rows accumulate] → Small rows, one per sign-in. Add a cleanup job when the table size matters.
- [The persona list shows users of every tenant] → Only in simulated mode, which holds synthetic users only.
- [Global unique username will clash across banks in Phase 2] → SSO replaces username sign-in before Phase 2 multi-tenancy.

## Migration Plan

Deploy runs both migrations. Set `IDENTITY_MODE=simulated` on dev and UAT, and remove `TENANT_ID`. Existing clients of `GET /v1/calendar/business-day` (only tests today) must sign in first. Rollback: revert the two migrations (`down` drops the tables and seed rows) and redeploy the previous build with `TENANT_ID` set.

## Open Questions

None.
