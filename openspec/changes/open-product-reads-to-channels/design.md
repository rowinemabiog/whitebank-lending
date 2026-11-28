# Design

## Context

`ProductsController` (`apps/api/src/products/products.controller.ts`) is `@Roles(...STAFF_ROLES)` and reads the tenant from `@CurrentStaff()`. The global `AuthGuard` (`apps/api/src/platform/auth.ts`) runs a route marked `@Channel()` as channel-only and every other non-public route as staff-only. Each path answers a valid token of the other kind with 403 (ADR-0007 R4). `@CurrentStaff()` and `@CurrentChannel()` read `req.staff` and `req.channel`, which the guard sets. Requirements are in `specs/products-loan-products/spec.md`.

## Goals / Non-Goals

**Goals:**

- The two product routes keep their URLs and serve staff and channel callers alike, each scoped to its own tenant.
- Later shared reads, if any, reuse one decorator.

**Non-Goals:**

- Eligibility pre-check, channel-specific product visibility, and HTTP reads of pinned versions (proposal "Out of scope").

## Approach

### Files

| File                                               | Change                                                                                                                                                                                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/platform/auth.ts`                    | `StaffOrChannel(...roles)` decorator; guard branch for shared routes; doc comments on `CurrentStaff`/`CurrentChannel` say each is `undefined` for the other kind on a shared route                                                                              |
| `apps/api/src/platform/index.ts`                   | Exports `StaffOrChannel`                                                                                                                                                                                                                                        |
| `apps/api/src/products/products.controller.ts`     | `@StaffOrChannel(...STAFF_ROLES)` on each of the two GET handlers replaces the class-level `@Roles(...STAFF_ROLES)`, so a write route added later is not shared by accident; handlers take both principals; channel responses drop the three decisioning fields |
| `apps/api/openapi.json`                            | Regenerated                                                                                                                                                                                                                                                     |
| `apps/api/test/products-loan-products.e2e-spec.ts` | One test per new Scenario                                                                                                                                                                                                                                       |
| `docs/adr/0007-channel-client-credentials.md`      | R4 amended; Status gets `Amended 2026-11-28 (#34)`                                                                                                                                                                                                              |
| `docs/adr/0006-simulated-staff-identity.md`        | R3 covers shared routes; Status gets `Amended 2026-11-28 (#34)`                                                                                                                                                                                                 |

### Decorator

`StaffOrChannel(...roles)` applies `Roles(...roles)` (staff roles, bearer auth, 401/403 docs), sets the channel metadata to `'shared'`, and adds `ApiSecurity('channel')`, an `X-Customer-Ref` `ApiHeader` with `required: false` ("Required with a channel token") and a 400 response. It does not reuse `Channel()`, because that one documents the header as required, and a staff client generated from `openapi.json` would then have to send it.

### Guard

The channel metadata is now `true` (from `@Channel()`) or `'shared'`. When it is set:

1. Look up the channel token by hash, as today. If it is found, check `X-Customer-Ref` (400), set `req.channel` and allow the request.
2. Not found and the route is channel-only: same as today (a staff session gives 403, otherwise 401).
3. Not found and the route is shared: fall through to the staff path unchanged (session lookup, then the roles check). There the "is it a channel token?" lookup is skipped (it already missed), so an unknown token gets 401.

A shared route never reaches the 403-for-wrong-kind branch for a valid token, because both kinds are right.

### Controller

Both handlers take `@CurrentStaff() staff: StaffPrincipal | undefined` and `@CurrentChannel() channel: ChannelPrincipal | undefined`. The tenant is `staff?.tenantId ?? channel!.tenantId`. For a channel caller, the DTO is built as today, then `coreProductCode`, `automation` and `autoApprovalLimit` are deleted from it. In `ProductDto` those three fields become `@ApiProperty({ required: false, description: '... Staff callers only.' })`. No second DTO class: the shape is the same minus three optional fields.

### Tests

These go in the existing `products-loan-products` suite. A `channelToken(tenantId)` helper inserts a `ChannelClient` with a synthetic 32-character secret, requests a token from `/v1/oauth/token`, and returns it, mirroring `platform-channel-access.e2e-spec.ts`. `afterEach` deletes the `ChannelClient` rows it created; their tokens cascade. The channel-list assertion checks `PL` with `toEqual` against `SEEDED_PL` minus the three fields, so a leaked field fails the test.

## Decisions

- **Same URLs, one shared-route decorator.** `@StaffOrChannel(...roles)` lets one route accept either token kind, and ADR-0007 R4 is amended to allow it. **Why:** the issue asks for the existing routes, and one decorator keeps the rule in the guard instead of in each controller.
- **`X-Customer-Ref` stays required with a channel token.** **Why:** ADR-0007 R5 stays unchanged ("every channel request carries it"), and the guard needs no new branch for it. In F1 the borrower is signed in to the app before applying, so the app has the reference.
- **Channel callers do not get `autoApprovalLimit`, `automation` or `coreProductCode`.** **Why:** they are decision policy and core plumbing, not borrower terms. Showing the auto-approval limit would let a borrower aim just under it.
- **Spec change only in `products-loan-products`.** `platform-channel-access` specifies channel-only and staff-only routes, and its Scenarios still hold for those. Shared-route behavior is observable only through the product routes, so it is specified there. The general rule lives in ADR-0007 R4.

## Rejected

- **Separate `/v1/channel/products` routes, `@Channel()` only.** These need no ADR change, but they duplicate two endpoints, and the issue names the existing routes.
- **Optional `X-Customer-Ref` on product reads** (for browsing before sign-in). This needs an ADR-0007 R5 amendment and a per-route flag. No flow needs pre-sign-in browsing yet.
- **One response shape for both kinds.** It is the smallest change, but it leaks the auto-approval threshold and automation setting to borrower apps.
- **Reusing `@Channel()` together with `@Roles()` on the controller.** It is the smallest guard change, but `Channel()` documents `X-Customer-Ref` as required, which would make it required for staff in the OpenAPI contract.
- **A separate `ChannelProductDto` class.** It is the same shape minus three fields. Optional fields with a "Staff callers only" description say the same thing with one schema.

## Risks / Trade-offs

- [A route meant to be staff-only is marked `@StaffOrChannel` by mistake] → The decorator name says what it does, and code review checks it. Every shared route still scopes by the caller's tenant (ADR-0007 R6).
- [A future field added to `ProductDto` leaks to channel callers by default] → The channel test compares the whole `PL` object with `toEqual`, so any new field fails it until someone decides whether channels see it.
