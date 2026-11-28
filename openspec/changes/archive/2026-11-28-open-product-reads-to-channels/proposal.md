# Proposal

## Why

In F1 step 01 the borrower applies in the WhiteBank app, so the app needs the bank's published loan products (`LND-INT-001`: an embeddable journey driven by product configuration). Today `GET /v1/products` and `GET /v1/products/{code}` (#11, `LND-PC-001`) accept only staff tokens, and a channel token from #10 gets 403. Issue #34 opens both routes to channel clients, scoped to the client's tenant.

## What Changes

- `GET /v1/products` and `GET /v1/products/{code}` accept a channel token as well as a staff token. With a channel token, the tenant is the channel client's (ADR-0007 R6), and the request needs `X-Customer-Ref` as on every channel request (ADR-0007 R5): a missing or malformed reference gets 400.
- Channel callers get the borrower-facing terms only: code, version, name, amount range, tenor range, fee and per-grade rates. The decisioning fields `autoApprovalLimit`, `automation` and `coreProductCode` are left out of their response, so borrowers cannot aim an application just under the auto-approval limit. Staff responses don't change.
- Staff behavior doesn't change: any staff role may still read, and the existing product Scenarios still pass.
- A new `@StaffOrChannel(...roles)` decorator in `platform` marks a shared route. Such a route accepts a staff token holding one of the roles, or a channel token. A route marked `@Channel()` alone still takes only channel tokens, and a route marked `@Roles()` alone still takes only staff tokens.
- ADR-0007 R4 is amended to allow shared routes.
- `openapi.json`: both product routes list both security schemes and an optional `X-Customer-Ref` header (required with a channel token), and the three staff-only fields become optional in `ProductDto`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `products-loan-products`: "Published loan products reference a core product (LND-PC-001)" now accepts a staff or channel token (401 without either). A new requirement, "Channel clients read published products (LND-INT-001)", lets channel clients list products and read one by code. The tenant comes from the channel client, the decisioning fields are left out, and another tenant's client gets 404 for a code it does not have.

## Impact

- **Nest modules:** `platform` (`auth.ts`: the `StaffOrChannel` decorator and the guard branch for shared routes, exported from `platform/index.ts`); `products` (`products.controller.ts`: the decorator swap, picking the tenant from either caller, and the narrower channel response).
- **API contract:** the two product routes gain the `channel` security scheme, an optional `X-Customer-Ref` header and a 400 response. `ProductDto.autoApprovalLimit`, `automation` and `coreProductCode` become optional (they are present for staff).
- **Database:** no change.
- **Docs:** ADR-0007 R4 amended.
- **Dependencies:** none.
- **Staff app:** unaffected; it does not call the product routes yet.

## ADR deviations

None. ADR-0007 R4 ("every other route ... accepts only staff tokens") is amended in this change to add shared routes. That is a rule change made through the ADR, not a violation.

## Out of scope

- Eligibility pre-check (`LND-PC-008`).
- Channel-specific product visibility, the rest of `LND-PC-001`: every published product of the tenant is listed to its channel clients.
- Reading pinned versions over HTTP (`LND-PC-006` stays a service-only lookup).
