# Tasks

## 1. Contract: decorator, guard, DTO, OpenAPI

- [ ] 1.1 In `apps/api/src/platform/auth.ts`, add `StaffOrChannel(...roles)` and the guard branch per design.md "Decorator" and "Guard", update the `CurrentStaff`/`CurrentChannel` doc comments, and export `StaffOrChannel` from `platform/index.ts`. Verify: typecheck passes, and the `platform-channel-access` and `platform-staff-identity` e2e suites pass unchanged.
- [ ] 1.2 In `apps/api/src/products/products.controller.ts`, mark `coreProductCode`, `automation` and `autoApprovalLimit` `required: false` with "Staff callers only." in their descriptions, replace `@Roles(...STAFF_ROLES)` with `@StaffOrChannel(...STAFF_ROLES)`, and implement design.md "Controller". Verify: typecheck and lint pass, and the existing `products-loan-products` e2e tests pass unchanged.
- [ ] 1.3 Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the diff touches only the two product routes (the `channel` security, the optional `X-Customer-Ref` header, the 400 response) and the three optional `ProductDto` fields, and the `openapi.json is up to date` test passes.

## 2. Scenario e2e tests (`apps/api/test/products-loan-products.e2e-spec.ts`)

- [ ] 2.1 Add the `channelToken(tenantId)` helper and the `ChannelClient` cleanup per design.md "Tests".
- [ ] 2.2 Add the e2e test `Channel client lists only its tenant's products`. Verify: with `XL` in another tenant and a Phase 1 channel token, `GET /v1/products` with `X-Customer-Ref: CUST-0001` gives 200, no `XL`, and `PL` `toEqual` `SEEDED_PL` without `coreProductCode`, `automation` and `autoApprovalLimit`.
- [ ] 2.3 Add the e2e test `Channel product request without customer reference is refused`. Verify: `GET /v1/products` with a Phase 1 channel token and no `X-Customer-Ref` gives 400 problem details.
- [ ] 2.4 Add the e2e test `Channel client reads a product by code`. Verify: `GET /v1/products/PL` with a Phase 1 channel token and `X-Customer-Ref: CUST-0001` gives 200 `toEqual` the same object as in 2.2.
- [ ] 2.5 Add the e2e test `Another tenant's client gets 404 for a product code it does not have`. Verify: `GET /v1/products/PL` with a channel token of a fresh random tenant and `X-Customer-Ref: CUST-0001` gives 404 problem details.
- [ ] 2.6 Keep the existing e2e tests `Product list returns the seeded personal loan`, `Another tenant's products are never listed`, `Unauthenticated product request is refused`, `Product is read by code`, `Unknown product code returns 404` and `Another tenant's product code returns 404` (their requirements are unchanged for staff). Verify: they pass unchanged, which proves staff tokens still work on both routes.

## 3. Docs

- [ ] 3.1 Amend ADR-0007 R4: a route marked `@StaffOrChannel(...roles)` accepts a staff token holding one of the roles or a channel token (with `X-Customer-Ref` per R5, tenant per R6), and the handler reads whichever of `@CurrentStaff()`/`@CurrentChannel()` is set. Add `Amended 2026-11-28 (#34)` to the Status line and mention shared routes in Consequences. In ADR-0006 R3, change "any route not marked `@Channel()`" so shared routes (`@StaffOrChannel`) are covered too. Verify: `pnpm format:check` passes.

## 4. Integration check

- [ ] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
