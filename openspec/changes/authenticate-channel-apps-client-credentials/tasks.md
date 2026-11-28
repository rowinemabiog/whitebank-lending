# Tasks

## 1. Schema and config

- [x] 1.1 Add `apps/api/src/platform/channel-client.entity.ts` with `ChannelClient` and `ChannelToken` per design.md "Tables" (unique `client_id`, FK with `ON DELETE CASCADE`), and register both in `PlatformModule`'s `TypeOrmModule.forFeature`. Verify: `pnpm --filter @whitebank-lending/api typecheck` passes.
- [x] 1.2 Generate `CreateChannelAccess` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateChannelAccess`. Verify: after `migration:run`, `\d channel_clients` and `\d channel_tokens` show the columns, the unique `client_id` and the FK; `migration:revert` drops them, then run again.
- [x] 1.3 Add `CHANNEL_CLIENT_TENANT_ID=00000000-0000-4000-8000-000000000001`, `CHANNEL_CLIENT_ID=whitebank-app-dev` and a dev-only placeholder `CHANNEL_CLIENT_SECRET` of at least 32 characters, with a comment pointing to ADR-0007, to `apps/api/.env.example` and the local `apps/api/.env`. Verify: `pnpm --filter @whitebank-lending/api dev` starts and the row appears in `channel_clients`.

## 2. Contract: decorators, guard, token endpoint, OpenAPI

- [x] 2.1 In `apps/api/src/platform/auth.ts`, rename `StaffAuthGuard` to `AuthGuard` and implement steps 1–5 of design.md "Guard". Add `ChannelPrincipal`, `Channel()` (with its Swagger decorators) and `CurrentChannel()`. Update `PlatformModule` and export `Channel`, `CurrentChannel` and `ChannelPrincipal` from `platform/index.ts`. Verify: typecheck and lint pass, and the existing `platform-staff-identity` e2e suite passes unchanged.
- [x] 2.2 Add `apps/api/src/platform/oauth.controller.ts` with `OAuthController` (`POST oauth/token`, tag `oauth`) and its request and response DTOs per design.md "Token endpoint", and `ChannelClientRegistration` per design.md "Boot registration". Register both in `PlatformModule`. Verify: typecheck passes.
- [x] 2.3 Add the `channel` OAuth2 scheme to `buildOpenApi` and regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the `openapi.json is up to date` test passes, and the diff adds only the token route, its schemas and the `channel` scheme.

## 3. Scenario e2e tests (`apps/api/test/platform-channel-access.e2e-spec.ts`)

- [x] 3.1 Set up the suite per design.md "Tests": random tenants, the `client()` and `channelToken()` helpers, saving and restoring `CHANNEL_CLIENT_*`, `IDENTITY_MODE` for staff sign-in, the probe controller, a problem-details assertion, the `startupError` helper and cleanup.
- [x] 3.2 Add the e2e test `Valid credentials return a token`. Verify: Basic credentials give 200 `{ access_token, token_type: 'Bearer', expires_in: 900 }` with `Cache-Control: no-store`, and the stored row's `expires_at` is within a minute of now + 15 minutes.
- [x] 3.3 Add the e2e test `Credentials in the form body are accepted`. Verify: form-encoded `client_id`/`client_secret` give 200 with an access token.
- [x] 3.4 Add the e2e test `Wrong secret is rejected`. Verify: 401 problem details with `WWW-Authenticate: Basic`.
- [x] 3.5 Add the e2e test `Unknown client is rejected`. Verify: id `nobody` gives 401 problem details.
- [x] 3.6 Add the e2e test `Unsupported grant type is rejected`. Verify: `grant_type=password` gives 400 problem details.
- [x] 3.7 Add the e2e test `Client from the environment can get a token`. Verify: after booting with the three vars set to this tenant, `env-app-<random>` and a 32-character secret, the token request returns 200.
- [x] 3.8 Add the e2e test `Old secret stops working after rotation`. Verify: after booting twice with different secrets, the first secret gives 401 problem details and the second gives 200.
- [x] 3.9 Add the e2e test `Partial channel client configuration stops startup`. Verify: `startupError` contains `must be set together`.
- [x] 3.10 Add the e2e test `Short channel client secret stops startup`. Verify: with a 31-character secret, `startupError` contains `at least 32 characters`.
- [x] 3.11 Add the e2e test `Channel client for an unknown tenant stops startup`. Verify: with a random uuid tenant, `startupError` contains `names no tenant`.
- [x] 3.11a Add the e2e test `Channel client of another tenant is not taken over`. Verify: with another tenant's client `shared-app-<random>` inserted and the env naming this tenant and the same id, `startupError` contains `belongs to another tenant`; the row's `tenant_id` is unchanged and its own secret still gets 200.
- [x] 3.12 Add the e2e test `Missing token on a channel route is rejected`. Verify: `GET probe/channel` without a token gives 401 problem details.
- [x] 3.13 Add the e2e test `Expired channel token is rejected`. Verify: after moving the token's `expires_at` into the past, `GET probe/channel` gives 401 problem details.
- [x] 3.14 Add the e2e test `Staff token on a channel route is refused`. Verify: a signed-in staff user holding all nine roles calling `GET probe/channel` with `X-Customer-Ref: CUST-0001` gets 403 problem details.
- [x] 3.15 Add the e2e test `Channel token on a staff route is refused`. Verify: a channel token calling `GET probe/staff` gets 403 problem details.
- [x] 3.16 Add the e2e test `Channel token reaches a channel route`. Verify: `GET probe/channel` with `X-Customer-Ref: CUST-0001` gives 200 with `customerRef: 'CUST-0001'`.
- [x] 3.17 Add the e2e test `Missing customer reference is rejected`. Verify: 400 problem details.
- [x] 3.18 Add the e2e test `Malformed customer reference is rejected`. Verify: `X-Customer-Ref: CUST 0001;` gives 400 problem details.
- [x] 3.19 Add the e2e test `Another tenant's client sees none of this tenant's holidays`. Verify: with this tenant's holiday on 2026-03-09 and the other tenant's 2026 holiday elsewhere, the other tenant's client gets `nextBusinessDay: '2026-03-09'`.
- [x] 3.20 Keep the existing e2e test `Another tenant's user sees none of this tenant's holidays` in `apps/api/test/platform-staff-identity.e2e-spec.ts` (its requirement is only narrowed to staff routes). Verify: it passes unchanged.

## 4. Docs

- [x] 4.1 Add `docs/adr/0007-channel-client-credentials.md` (Status, Context, Decision with R-numbers, Consequences) covering: client credentials only for confidential server-side clients; one env-registered client per deployment, upserted at boot, never deleted (disable by deleting the row) and never moved between tenants; the env-held credential as a Phase 1 exception to ADR-0002 R2 until versioned tenant configuration lands; opaque 15-minute tokens stored as a hash; the wrong-kind 403 and deny by default; the trusted `X-Customer-Ref` as an accepted risk; the tenant always from the client; the token endpoint's `client_id` lookup and the guard's channel-token lookup as exceptions to ADR-0002 R1. Verify: it follows the format of ADR-0006.
- [x] 4.2 Amend ADR-0006: R3 (`@Roles()` on every non-public route; also rename `StaffAuthGuard` to `AuthGuard`) and R5 (tenant from the signed-in user) apply to staff routes, with channel routes governed by ADR-0007; R6 says its three exceptions are the only ones for staff identity and points to ADR-0007 for the channel ones; the Status line gets an `Amended 2026-11-28 (#10)` note. Verify: `pnpm format:check` passes.

## 5. Integration check

- [x] 5.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test --force` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- Spec review, code review, manual test through Swagger `/docs` and `curl` on the worktree API port.
- Archive the change and check `openspec/specs/platform-channel-access/spec.md`.
