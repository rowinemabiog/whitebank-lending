# Proposal

## Why

Every staff endpoint so far runs anonymously as the deployment's tenant (`TENANT_ID` env). Wave 1 features (booking with maker-checker, compliance escalations, configuration) need to know who is calling, which roles they hold and which tenant they belong to. Issue #7 delivers that foundation with a simulated staff identity, because the WhiteBank backoffice identity module (`LND-PLT-001`) is not available to integrate yet. It covers `LND-PLT-001` (simulated until SSO), `LND-NFR-009` (role-based access; attribute rules and MFA deferred) `LND-CMP-011` (segregation of duties by role design) and `LND-NFR-007` (tenant identifier on every record, here taken from the signed-in user).

## What Changes

- New `staff_users` table (tenant, globally unique username, display name, title, unit, roles) seeded by a migration with the nine fictional prototype personas under the synthetic Phase 1 tenant.
- New `staff_sessions` table: opaque bearer tokens, stored only as a hash, with an 8-hour expiry.
- New endpoints:
  - `GET /v1/auth/simulated-users` (public): the users that simulated sign-in can pick, for the staff sign-in page (#8).
  - `POST /v1/auth/sessions` (public): signs a user in by username without a password, returning a token, its expiry and the user's roles.
  - `DELETE /v1/auth/sessions/current`: signs out, so the token stops working.
  - `GET /v1/me`: the signed-in user's username, display name, title, unit and roles.
  - The first two are refused with 403 unless `IDENTITY_MODE=simulated` and `NODE_ENV` is not `production`.
- A global guard requires a valid bearer token on every route except those marked public (health, the two sign-in routes). `/docs` is not a Nest route and stays open outside production as before. A missing, invalid, expired or signed-out token gets 401 problem details.
- Role checks: every non-public route declares the roles it allows with `@Roles()`, following the prototype `NAV` lists; a route that declares none is refused to everyone (deny by default). Compliance may call any GET on a staff route and may call a non-GET only where the route names compliance.
- **BREAKING (env):** the requesting tenant comes from the signed-in user. The `TENANT_ID` env var and provider are removed; `BusinessDaysService.addBusinessDays` takes the tenant as an argument. `GET /v1/calendar/business-day` now needs a signed-in user (any staff role). Its spec does not change; its e2e tests sign in.
- New env var `IDENTITY_MODE` (`simulated` is the only value that enables sign-in).
- New ADR-0006: simulated staff identity until backoffice SSO, refused in production.
- `openapi.json` gains the routes, a bearer security scheme on every non-public route, and 401/403 responses.

## Capabilities

### New Capabilities

- `platform-staff-identity`: simulated staff sign-in and sign-out, the signed-in profile, the sign-in requirement on every staff route, role-based route access with compliance read-only, and the tenant taken from the signed-in user.

### Modified Capabilities

None. `platform-business-days` keeps its requirements; only how its tests authenticate changes.

## Impact

- **Nest modules:** `platform` owns identity (PRD 6.11, `LND-PLT-001`): entities, the auth and me controllers, the guard and the decorators. `platform/index.ts` exports `Roles`, `Public`, `CurrentStaff`, the role constants and the `StaffPrincipal` type so later modules can protect their routes. `PlatformModule` registers the guard as a global `APP_GUARD`; `app.module.ts` does not change. `platform`'s calendar controller and business-days service change to take the tenant from the signed-in user.
- **Database:** one migration creates both tables; one migration seeds the nine personas.
- **API contract:** four new routes; every existing non-public route gains bearer security and 401/403 responses.
- **Config:** `IDENTITY_MODE=simulated` added to `apps/api/.env.example`; `TENANT_ID` removed from it and from CI (tests set `IDENTITY_MODE` themselves).
- **Docs:** ADR-0006; `docs/setup-decisions.md` narrows the deferred staff-auth item to SSO and MFA.
- **Dependencies:** none. Tokens use `node:crypto` (`randomBytes`, `createHash`); the guard uses `@nestjs/core`'s `Reflector`. No Passport or JWT library: tokens are opaque and checked against the database.

## ADR deviations

- **ADR-0002 R1 (every query on tenant data filters by tenant):** three identity queries do not filter by tenant, because they run before the tenant is known or serve the pre-sign-in persona picker:
  1. sign-in looks the user up by globally unique username;
  2. the guard looks the session up by token hash (the session row then supplies the tenant);
  3. `GET /v1/auth/simulated-users` lists the users of every tenant.

  **Why:** the tenant is what sign-in establishes; there is nothing to filter by yet. The list exists only in simulated mode, outside production, where every user is a synthetic persona.
  **Remedy:** ADR-0006 records these three queries as the only exceptions. SSO replaces queries 1 and 3 (the identity provider supplies the tenant); query 2 stays, keyed by an unguessable token hash. The PR repeats this under "ADR violations".

- **ADR-0004 R1 (breaking changes go to a new version):** `GET /v1/calendar/business-day` stays on v1 but now requires a bearer token.
  **Why:** it has no client outside this repo's tests; #8, its first real consumer, merges after this change. A v2 kept alongside an anonymous v1 for 12 months would keep an unauthenticated tenant-data route open.
  **Remedy:** none needed after merge; the PR repeats this under "ADR violations".

## Out of scope

- OIDC/SSO to the WhiteBank backoffice and MFA (`LND-PLT-001`, `LND-NFR-009`): a later issue replaces the simulated sign-in endpoint and keeps the session and guard contract.
- User and role administration, tenants renaming or adding roles, a roles table.
- Attribute-based rules by branch, product or amount (`LND-NFR-009`), and maker-checker on sensitive actions (`LND-CMP-011`, delivered by #22/#23).
- Channel-app authentication (#10), the platform operator role (Phase 2).
- The staff sign-in page, cookie and navigation (#8).
- Cleanup of expired session rows, sliding expiry, refresh tokens, an audit log entry for sign-in.
- The tenant name in `/me` (no tenant configuration exists yet).
