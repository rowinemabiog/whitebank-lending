# Proposal

## Why

The WhiteBank mobile and web apps will call this API for the borrower journey (F1 steps 01 and 04, F6 step 03), but today only staff can authenticate. PRD 9.4 calls for OAuth 2.0 client credentials for client systems, with access limited to the tenant's own data. Issue #10 delivers that channel access: the authentication slice of `LND-INT-001` (embeddable journey APIs for the WhiteBank apps), the caller-kind part of `LND-NFR-009` (access control) and, for channel requests, `LND-NFR-007` (tenant identifier on every request, here taken from the channel client).

## What Changes

- New `channel_clients` table (tenant, globally unique client id, SHA-256 hash of the secret). At boot the API reads `CHANNEL_CLIENT_TENANT_ID`, `CHANNEL_CLIENT_ID` and `CHANNEL_CLIENT_SECRET` and upserts that one client. None set: no client is registered. Some set but not all, a secret shorter than 32 characters, an unknown tenant, or a client id that already belongs to another tenant: startup fails. Boot never deletes clients or moves them between tenants.
- New `channel_tokens` table: opaque bearer tokens, stored only as a hash, with a 15-minute expiry.
- New public endpoint `POST /v1/oauth/token` (RFC 6749 §4.4). It accepts a form-encoded `grant_type=client_credentials`, with credentials sent by HTTP Basic or as `client_id`/`client_secret` in the body. It returns 200 `{ access_token, token_type: "Bearer", expires_in: 900 }` with `Cache-Control: no-store`. A wrong secret or unknown client gets 401 and a missing or unsupported grant type gets 400, both as problem details (ADR-0004 R2 wins over RFC 6749's error body).
- The global guard tells staff callers from channel callers. Routes marked with the new `@Channel()` decorator accept only channel tokens, and every other protected route accepts only staff tokens. A valid token of the wrong kind gets 403, and an unknown or expired token gets 401.
- Every channel request carries the borrower's synthetic customer reference in an `X-Customer-Ref` header (1–64 characters from `[A-Za-z0-9_-]`). A missing or malformed header gets 400. The API trusts the reference the authenticated client sends; borrower sign-in is the app's job.
- `@CurrentChannel()` gives handlers `{ tenantId, clientId, customerRef }`. The tenant always comes from the client that holds the token.
- New ADR-0007 records the channel-access rules. ADR-0006 is amended so that R3 (every non-public route declares `@Roles()`) and R5 (tenant from the signed-in user) apply to staff routes, with ADR-0007 covering channel routes, and so that R6 points to ADR-0007 for two more tenant-less lookups.
- `openapi.json` gains the token endpoint and an OAuth2 client-credentials security scheme named `channel`.

## Capabilities

### New Capabilities

- `platform-channel-access`: client-credentials tokens for channel apps, registering the channel client from the environment, channel-only and staff-only routes, the customer reference on every channel request, and the tenant taken from the channel client.

### Modified Capabilities

- `platform-staff-identity`: "Tenant comes from the signed-in user (LND-NFR-007)" is narrowed to staff routes; channel routes take the tenant from the channel client (`platform-channel-access`). Its other requirements are unchanged: a channel token on a staff route is a token staff sign-in never issued, and its 403 outcome is specified in `platform-channel-access`.

## Impact

- **Nest modules:** `platform` owns channel access (PRD 6.11 platform administration, PRD 9.4), alongside staff identity. It gets two new entities, the token controller, the boot registration, the `@Channel()`/`@CurrentChannel()` decorators and the extended global guard. `platform/index.ts` exports `Channel`, `CurrentChannel` and `ChannelPrincipal` so intake (#11 onwards) can protect its channel routes. `app.module.ts` does not change.
- **Database:** one generated migration creates both tables. There is no seed migration; the client comes from the environment.
- **API contract:** one new route and the `channel` security scheme. No existing route changes.
- **Config:** the three `CHANNEL_CLIENT_*` vars, with dev-only placeholder values, are added to `apps/api/.env.example`.
- **Docs:** ADR-0007 is added and ADR-0006 R3, R5 and R6 are amended.
- **Dependencies:** none. Tokens and hashes use `node:crypto` (`randomBytes`, `createHash`, `timingSafeEqual`). Express parses form bodies by default. No Passport, OAuth server or JWT library is needed: tokens are opaque and checked against the database.
- **Staff app:** unaffected.

## ADR deviations

- **ADR-0006 R3 (every non-public route declares `@Roles()`) and R5 (the tenant is the signed-in user's, read through `@CurrentStaff()`):** channel routes declare `@Channel()` instead of `@Roles()`, and take the tenant from the channel client through `@CurrentChannel()`. The client's tenant is set once, at registration, from `CHANNEL_CLIENT_TENANT_ID`; modules still never read a tenant from configuration or the request.

  **Why:** channel callers are client systems, not staff users; they hold no staff roles and no staff session.
  **Remedy:** not a violation once merged. This change amends ADR-0006 R3 and R5 to scope them to staff routes and point to ADR-0007, which states the channel equivalents (deny by default, tenant from the client).

- **ADR-0002 R2 (bank-specific credentials live in versioned tenant configuration):** the channel client's id, secret and tenant come from deployment env vars and are stored in an unversioned `channel_clients` table that boot updates in place.

  **Why:** the issue puts the secret in env at boot. No tenant-configuration store or versioning exists yet, and Phase 1 has one bank with one app backend.
  **Remedy:** move channel credentials into versioned tenant configuration when per-tenant credentials (`LND-IH-002`) or config versioning lands. The table stays the registry, so the guard and token endpoint don't change. The PR repeats this under "ADR violations".

- **ADR-0002 R1 (every query on tenant data filters by tenant):** two more lookups run before the tenant is known:
  1. the token endpoint looks the client up by its globally unique `client_id`;
  2. the guard looks the channel token up by its hash, and the token row then supplies the tenant.

  The boot upsert also looks up by `client_id`, but it writes the tenant from configuration.

  **Why:** issuing and checking the token is what establishes the tenant, so there is nothing to filter by yet.
  **Remedy:** ADR-0007 lists these lookups as exceptions, and ADR-0006 R6 points to it. The PR repeats this under "ADR violations".

## Out of scope

- Mutual TLS, fine-grained scopes (any `scope` sent is ignored), borrower sign-in or borrower-level tokens, and webhooks.
- More than one client per deployment, and client administration through an API or UI.
- Real channel business endpoints (application intake etc., later issues). This change tests channel routes through a test-only probe.
- Cleanup of expired token rows, and refresh tokens (RFC 6749 §4.4.3).
