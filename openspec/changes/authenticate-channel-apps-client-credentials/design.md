# Design

## Context

`platform` owns staff identity (ADR-0006). Its global `StaffAuthGuard` (`apps/api/src/platform/auth.ts`) checks an opaque bearer token against `staff_sessions` by SHA-256 hash, then applies `@Roles()`. A route with no `@Roles()` and no `@Public()` is refused (deny by default). Errors leave only through `ProblemDetailsFilter`, which keeps headers already set on the response. Express parses JSON and form bodies by default. `apps/api/src/db/data-source.ts` loads the local `.env` into `process.env` without overwriting real env vars. Requirements are in `specs/platform-channel-access/spec.md`. Every decision below was settled in the #10 grill.

## Goals / Non-Goals

**Goals:**

- Intake and self-service modules protect a channel route with one decorator and read `{ tenantId, clientId, customerRef }` from one parameter decorator.
- Channel and staff callers can never cross over: a valid token of the wrong kind gets 403.
- The client registry is a table, so several clients per tenant or client administration can come later without changing the guard or the token endpoint.

**Non-Goals:**

- mTLS, scopes, borrower tokens, webhooks, client admin, token cleanup. See proposal "Out of scope".

## Approach

### Files

| File                                                     | Holds                                                                                                                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api/src/platform/channel-client.entity.ts`         | `ChannelClient` and `ChannelToken` entities                                                                                                                                    |
| `apps/api/src/platform/auth.ts`                          | `StaffAuthGuard` renamed `AuthGuard` and extended per "Guard"; adds `Channel()`, `CurrentChannel()`, `ChannelPrincipal`                                                        |
| `apps/api/src/platform/oauth.controller.ts`              | `OAuthController` (`POST oauth/token`), its DTOs, and `ChannelClientRegistration` (the boot upsert, an `OnApplicationBootstrap` provider)                                      |
| `apps/api/src/platform/platform.module.ts`               | Registers both entities, `OAuthController`, `ChannelClientRegistration` and `AuthGuard` as `APP_GUARD`                                                                         |
| `apps/api/src/platform/index.ts`                         | Also exports `Channel`, `CurrentChannel`, `ChannelPrincipal`                                                                                                                   |
| `apps/api/src/configure-app.ts`                          | `addOAuth2(...)` scheme `channel` in `buildOpenApi`                                                                                                                            |
| `apps/api/src/db/migrations/<ts>-CreateChannelAccess.ts` | Generated: both tables                                                                                                                                                         |
| `apps/api/test/platform-channel-access.e2e-spec.ts`      | One test per Scenario, plus a test-only probe controller                                                                                                                       |
| `apps/api/.env.example`                                  | The three `CHANNEL_CLIENT_*` vars with dev placeholders                                                                                                                        |
| `docs/adr/0007-channel-client-credentials.md`            | New ADR                                                                                                                                                                        |
| `docs/adr/0006-simulated-staff-identity.md`              | R3 and R5 scoped to staff routes with a pointer to ADR-0007; R6: "the only three" → "the only three for staff identity; ADR-0007 adds the channel ones"; `Amended` status note |

### Tables

`channel_clients`:

| Column        | Type          | Notes                                  |
| ------------- | ------------- | -------------------------------------- |
| `id`          | `uuid`        | PK, `gen_random_uuid()`                |
| `tenant_id`   | `uuid`        | `NOT NULL`                             |
| `client_id`   | `text`        | `NOT NULL`, unique across all tenants  |
| `secret_hash` | `text`        | `NOT NULL`, SHA-256 of the secret, hex |
| `created_at`  | `timestamptz` | `NOT NULL DEFAULT now()`               |

`channel_tokens`:

| Column              | Type          | Notes                                                      |
| ------------------- | ------------- | ---------------------------------------------------------- |
| `token_hash`        | `text`        | PK, SHA-256 of the token, hex                              |
| `tenant_id`         | `uuid`        | `NOT NULL`, copied from the client                         |
| `channel_client_id` | `uuid`        | `NOT NULL`, FK → `channel_clients(id)` `ON DELETE CASCADE` |
| `expires_at`        | `timestamptz` | `NOT NULL`, issue time + 15 minutes                        |
| `created_at`        | `timestamptz` | `NOT NULL DEFAULT now()`                                   |

The cascade means that deleting a client row, which is how a client is disabled, kills its tokens at once.

### Boot registration (`ChannelClientRegistration.onApplicationBootstrap`)

1. Read `CHANNEL_CLIENT_TENANT_ID`, `CHANNEL_CLIENT_ID` and `CHANNEL_CLIENT_SECRET`. All unset or empty → return (no client).
2. Some but not all set → throw `CHANNEL_CLIENT_TENANT_ID, CHANNEL_CLIENT_ID and CHANNEL_CLIENT_SECRET must be set together`.
3. Secret shorter than 32 characters → throw `CHANNEL_CLIENT_SECRET must be at least 32 characters`.
4. No `tenants` row with that `tenant_id` (or not a uuid) → throw `CHANNEL_CLIENT_TENANT_ID names no tenant`.
5. A `channel_clients` row with that `client_id` already belongs to another tenant → throw `CHANNEL_CLIENT_ID belongs to another tenant`.
6. Upsert on `client_id`: insert, or update `secret_hash = hashToken(secret)` (never `tenant_id`). Never delete.

A throw makes `app.init()` reject, so the process does not start. The tests use the existing `startupError` pattern from `integration-hub-credit-bureau.e2e-spec.ts`. Error messages name variables, never values.

### Token endpoint (`POST /v1/oauth/token`, `@Public()`)

- `@HttpCode(200)` and `@ApiConsumes('application/x-www-form-urlencoded')`. JSON bodies are also parsed, as on every route, which does no harm.
- Body DTO: `grant_type` (`@IsIn(['client_credentials'])`, required), and optional `client_id`, `client_secret` and `scope` (strings of at most 256 characters; `scope` is accepted and ignored so that standard OAuth clients that send it are not rejected by `forbidNonWhitelisted`). A missing or other `grant_type` → 400 validation problem details.
- Credentials: `Authorization: Basic base64(id:secret)` (each part form-urldecoded, RFC 6749 §2.3.1), or `client_id` + `client_secret` in the body. Both given → 400 `Use one client authentication method`. Neither given, or an incomplete pair → 401.
- Look the client up by `client_id` and compare `hashToken(secret)` to `secret_hash` with `timingSafeEqual` (both are 64-character hex). A miss or a mismatch → 401 `Invalid client credentials`, with `WWW-Authenticate: Basic` set first. Unknown client and wrong secret give the same answer.
- Issue: `token = randomBytes(32).toString('base64url')` and insert `channel_tokens` with `expires_at = now + 15 min`. Respond `{ access_token, token_type: 'Bearer', expires_in: 900 }` with `Cache-Control: no-store`. The token and secret are never logged.
- Response DTO properties are snake_case, as RFC 6749 requires.

### Guard (`AuthGuard`, global; replaces `StaffAuthGuard`)

1. `@Public()` → allow.
2. No `Authorization: Bearer <token>` → 401 (`WWW-Authenticate: Bearer`). Otherwise `hash = hashToken(token)`.
3. Route or controller is `@Channel()`:
   - Find an unexpired `channel_tokens` row by hash, joined to its client. Found → go to 4.
   - Otherwise an unexpired `staff_sessions` row with that hash exists → 403. Otherwise → 401.
4. Check `X-Customer-Ref` against `/^[A-Za-z0-9_-]{1,64}$/`. No match → 400 `X-Customer-Ref header is missing or malformed`. Set `req.channel = { tenantId, clientId, customerRef }` and allow.
5. Not a channel route: run the existing staff path (session lookup, then `@Roles()` and compliance GET). When there is no staff session, check `channel_tokens` for that hash: an unexpired channel token → 403, otherwise 401.

The cross lookup only runs on the failure path, so valid calls still cost one query. `Channel()` is `applyDecorators(SetMetadata(CHANNEL_KEY, true), ApiSecurity('channel'), ApiHeader({ name: 'X-Customer-Ref', required: true, ... }), ApiUnauthorizedResponse, ApiForbiddenResponse, ApiBadRequestResponse)`. `CurrentChannel()` returns `req.channel`.

### OpenAPI

`buildOpenApi` adds `addOAuth2({ type: 'oauth2', flows: { clientCredentials: { tokenUrl: '/v1/oauth/token', scopes: {} } } }, 'channel')`. The existing bearer scheme keeps its description, and the `/docs` "Authorize" dialog can fetch a channel token.

### Tests (`apps/api/test/platform-channel-access.e2e-spec.ts`)

- Each test uses fresh random tenants. A `client(tenantId)` helper inserts a `channel_clients` row with a random `client_id` and a known 32-character synthetic secret, and returns its id and secret. A `channelToken()` helper calls the token endpoint. Cleanup deletes the test tenants' clients (tokens cascade), staff users and holidays.
- The environment scenarios save and restore the three `CHANNEL_CLIENT_*` vars, because the local `.env` may set them.
- The probe controller is `@Channel() GET probe/channel` returning `{ customerRef, nextBusinessDay }`, where `nextBusinessDay = businessDays.addBusinessDays(channel.tenantId, '2026-03-06', 1)`, plus `@Roles(...STAFF_ROLES) GET probe/staff`.
- The staff tokens for the cross-kind scenario come from simulated sign-in, as in `platform-staff-identity.e2e-spec.ts`.
- Expired token: move the row's `expires_at` into the past.

## Decisions

1. **Trust the customer reference the app sends.** The channel client is a confidential server-side client that has already signed the borrower in, and PRD 9.4 covers only client authentication. It is recorded as an accepted risk in ADR-0007, to revisit when WhiteBank's borrower identity interface is known.
2. **Opaque tokens stored as a SHA-256 hash in `channel_tokens`.** Same pattern as staff sessions: it reuses `hashToken` and the guard's lookup, needs no dependency and no signing key, and deleting a row revokes the token.
3. **15-minute tokens, no refresh token.** "Short-lived" (issue), and RFC 6749 §4.4.3 says not to issue refresh tokens for client credentials: the client simply asks again.
4. **One client per deployment, upserted at boot from three env vars.** This follows the issue ("secret read from env at boot"). The tenant comes from env rather than code, which meets ADR-0002 R2's "no bank-specific code". But a bank's credential held in env and an unversioned table breaks R2's "credentials live in versioned tenant configuration": a declared deviation (proposal "ADR deviations"), resolved when per-tenant credentials (`LND-IH-002`) or config versioning land. None set → no client; partial, short, unknown tenant, or a client id that belongs to another tenant → startup fails. Boot never moves a client between tenants. Tests insert rows for other tenants directly.
5. **SHA-256 for the secret with a 32-character minimum and constant-time comparison.** A high-entropy secret makes a slow hash pointless and only slows every token request.
6. **RFC 6749 request and response, problem-details errors.** Form-encoded `grant_type=client_credentials`, Basic or body credentials, 200 `{access_token, token_type, expires_in}` with `no-store`. Errors follow ADR-0004 R2 (401 bad credentials, 400 grant type), not RFC 6749's `{"error": ...}` body. No UI ever shows these errors: the endpoint is called server to server by the app's backend.
7. **One global guard for both kinds; a wrong-kind token gets 403.** The acceptance criteria need 403 rather than 401, so the guard must recognise the other kind's token. Extending the existing guard keeps deny-by-default in one place.
8. **ADR-0007 plus amendments to ADR-0006 R3, R5 and R6.** ADR-0007 holds the tenant-less lookups (token endpoint, guard, and the boot registration's tenant-checked lookup), the trust decision, deny by default for channel routes and the tenant-from-client rule. ADR-0006 R3 and R5 are scoped to staff routes and R6 points to ADR-0007, so the two ADRs never contradict each other.
9. **`X-Customer-Ref` header, required on every channel route.** 1–64 characters from `[A-Za-z0-9_-]`, 400 when missing or malformed, exposed through `@CurrentChannel()`. Not checked against a customer table yet (none exists). An opt-out comes when a channel route without a borrower needs it.
10. **Probe controller in the e2e file only.** No production channel endpoint is added. Tenant isolation is shown on real tenant data (holidays through `BusinessDaysService`).
11. **Rotate by changing the env secret and restarting; disable by deleting the row; no token cleanup.** The old secret stops working immediately, and issued tokens live out their 15 minutes at most. Boot never deletes, so other clients are safe. Expired rows stay, as ADR-0006 already accepts for staff sessions.

## Rejected

- **Borrower-level tokens or signed assertions:** no PRD basis and no WhiteBank borrower identity interface yet. Borrower sign-in is out of scope (issue).
- **JWT access tokens:** they need a signing key and either a new dependency or hand-rolled HMAC code, and can't be revoked before expiry. The single indexed lookup they would save does not matter at this scale.
- **Refresh tokens or longer lifetimes:** RFC 6749 advises against refresh tokens for client credentials, and the issue asks for short-lived tokens.
- **scrypt/argon2 for the secret:** these only protect low-entropy secrets, which the 32-character minimum rules out.
- **RFC 6749 `{"error": "invalid_client"}` bodies:** they conflict with ADR-0004 R2. OAuth client libraries treat any 400/401 as failure.
- **A separate `ChannelAuthGuard`:** two global guards would each need to know about the other's routes to keep deny-by-default and return the cross-kind 403.
- **A seed migration with a fixed client id:** the issue puts the secret in env, and a seed would hard-code the Phase 1 tenant in data meant to be configuration.
- **Client config as a JSON env var listing many clients:** speculative (one app backend in Phase 1), and harder to validate and document.
- **A real `GET /v1/channel/...` endpoint for testing:** no product need yet; it would be dead surface in the contract.
- **Optional customer reference:** every Phase 1 channel flow (F1, F6) acts for a borrower. Required-by-default is safer, and an opt-out is cheap to add.

## Risks / Trade-offs

- [The API trusts the customer reference, so a compromised app backend can act for any borrower of its tenant] → The client must be a confidential server-side client (ADR-0007). Tokens are short-lived and the secret can be rotated. Tenant isolation still holds. Revisit when borrower identity is known.
- [Unsetting the env vars leaves the client active] → ADR-0007 says disabling means deleting the row, and the cascade kills its tokens.
- [Expired `channel_tokens` rows accumulate (about 96 a day per client at one token per 15 minutes)] → Small. Cleanup comes together with staff sessions.
- [The global throttle (100/min per IP) is the only brute-force limit on the token endpoint] → The 32-character random secret makes guessing infeasible. Per-route limits are already flagged in `app.module.ts`.

## Migration Plan

The generated migration only adds tables. Deploy sets the three env vars. Rollback: revert the migration (it drops both tables) and unset the vars.
