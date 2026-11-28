# ADR-0006: Simulated staff identity until backoffice SSO

Status: Accepted (2026-11-28). Amended 2026-11-28 (#10): R3, R5 and R6 cover staff routes; channel routes follow ADR-0007. Amended 2026-11-28 (#34): R3 covers shared routes.

## Context

`LND-PLT-001` says staff sign in through the WhiteBank backoffice identity module, with SSO and MFA. That module's interface (OIDC? which IdP?) is not known yet (`docs/setup-decisions.md`). Wave 1 features still need to know who is calling, which roles they hold and which tenant they belong to, so that segregation of duties (`LND-CMP-011`) and tenant scoping (`LND-NFR-007`) can be built and tested now. Every environment outside production holds synthetic data only (PRD 9.5).

## Decision

- R1: Until backoffice SSO is integrated, staff sign in by username alone (`POST /v1/auth/sessions`). This works only when `IDENTITY_MODE=simulated` and `NODE_ENV` is not `production`. Anywhere else, sign-in and the simulated-user list return 403. Real customer or staff data never goes into an environment where simulated sign-in is enabled.
- R2: Sign-in returns an opaque bearer token. Only its SHA-256 hash is stored (`staff_sessions`), with a fixed 8-hour expiry, and sign-out deletes it. Tokens are never logged.
- R3: The global `AuthGuard` requires a valid token on every route except those marked `@Public()`. Every staff route (any route not marked `@Channel()`, ADR-0007), and every shared route (`@StaffOrChannel()`), declares its allowed roles with `@Roles()`, following the prototype `NAV` lists. A route with no `@Roles()` is refused to everyone (deny by default).
- R4: The `compliance` role may call any GET on a route that declares roles. It may call other methods only where `@Roles()` names `compliance`.
- R5: The tenant of every staff request is the signed-in user's tenant, read through `@CurrentStaff()`. Modules never take a tenant from configuration or the request body.
- R6: Exceptions to ADR-0002 R1 (every query filters by tenant). These are the only three for staff identity, because they run before the tenant is known (ADR-0007 R7 adds the channel ones):
  1. the sign-in lookup by globally unique username;
  2. the guard's session lookup by token hash, which then supplies the tenant;
  3. `GET /v1/auth/simulated-users`, which lists every tenant's users and is enabled only under R1.

## Consequences

Features can test roles and tenant isolation today, and SoD starts from role design. Replacing simulated sign-in with SSO swaps only the sign-in endpoint: the session, the guard, `@Roles()` and `@CurrentStaff()` stay. SSO also removes exceptions 1 and 3 of R6, because the identity provider supplies the tenant. Simulated sign-in has no password or MFA, so `LND-PLT-001` and the MFA part of `LND-NFR-009` stay open until SSO lands. Usernames are unique across tenants, which Phase 2 multi-tenancy would outgrow, and SSO replaces them before then. Expired session rows are not cleaned up yet.
