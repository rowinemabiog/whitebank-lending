# ADR-0007: Channel apps authenticate with client credentials

Status: Accepted (2026-11-28). Amended 2026-11-28 (#34): R4 adds shared routes.

## Context

The WhiteBank mobile and web apps call this API for the borrower journey (`LND-INT-001`). PRD 9.4 asks for OAuth 2.0 client credentials for client systems, with access limited to the tenant's own data. Borrower sign-in is the app's job, and WhiteBank's borrower identity interface is not known yet. Staff identity (ADR-0006) already uses opaque, hashed bearer tokens and one global guard. Phase 1 has one bank and one app backend, and no tenant-configuration store exists yet.

## Decision

- R1: Channel apps get tokens from `POST /v1/oauth/token` (RFC 6749 §4.4, `grant_type=client_credentials`) with their client id and secret, sent by HTTP Basic or in the form body. Only confidential, server-side clients (the app backend) hold a secret. It never ships in a mobile or web bundle. Errors are problem details (ADR-0004 R2), not RFC 6749 error bodies.
- R2: A deployment registers one channel client from `CHANNEL_CLIENT_TENANT_ID`, `CHANNEL_CLIENT_ID` and `CHANNEL_CLIENT_SECRET`, upserted into `channel_clients` at boot. The rules:
  - All three or none must be set. The secret must be at least 32 characters, the tenant must exist, and the client id must not belong to another tenant. Otherwise startup fails.
  - Boot only ever writes the secret hash for an existing client. It never moves a client between tenants and never deletes one.
  - To rotate the secret, change it and restart. To disable a client, delete its row: its tokens go with it.
  - Holding a bank's credential in env, in an unversioned table, is a Phase 1 exception to ADR-0002 R2. It moves into versioned tenant configuration when per-tenant credentials (`LND-IH-002`) or config versioning land.
- R3: Tokens are opaque, last 15 minutes and come with no refresh token. Only their SHA-256 hash is stored (`channel_tokens`), and so is the client secret's. Tokens and secrets are never logged.
- R4: Routes marked `@Channel()` accept only channel tokens, and every other route except `@Public()` ones accepts only staff tokens (ADR-0006 R3). A valid token of the wrong kind gets 403. An unknown or expired token gets 401. A route marked neither way is refused to everyone. A shared route, marked `@StaffOrChannel(...roles)`, accepts a staff token holding one of the roles or a channel token. A channel caller still follows R5 and R6. The handler reads whichever of `@CurrentStaff()` and `@CurrentChannel()` is set. Use it only for reads that make sense to both kinds of caller, such as the published product catalog.
- R5: Every channel request carries the borrower's customer reference in `X-Customer-Ref` (1–64 characters from `[A-Za-z0-9_-]`, else 400). The API trusts it as sent by the authenticated client. This is an accepted risk, to revisit when WhiteBank's borrower identity interface is known.
- R6: The tenant of every channel request is the tenant of the client that holds the token, read through `@CurrentChannel()`. Modules never take a tenant from configuration, headers or the request body.
- R7: Exceptions to ADR-0002 R1 (every query filters by tenant). They run before the tenant is known:
  1. the token endpoint's lookup of the client by globally unique `client_id`;
  2. the guard's lookup of a channel token by hash, which then supplies the tenant;
  3. the boot registration's lookup by `client_id`, which checks the tenant before writing.

## Consequences

Intake and self-service protect a channel route with `@Channel()` and read `{ tenantId, clientId, customerRef }` from `@CurrentChannel()`. Staff and channel callers can never cross over, except on shared routes, where each still gets its own tenant. Because the registry is a table, several clients per tenant or client administration can come later without changing the guard or the token endpoint. Until borrower identity is integrated, a compromised app backend could act for any borrower of its own tenant, though never for another tenant's. Short token life and secret rotation limit the exposure. mTLS (PRD 9.4) and scopes are not built. Expired token rows are not cleaned up yet, as with staff sessions.
