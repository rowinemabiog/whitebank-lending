# Tasks

## 1. Schema and contracts

- [ ] 1.1 Create `apps/api/src/self-service/offer.entity.ts` with `Offer`, following design.md "Table `offers`". Use the `numeric` money columns with `numericTransformer`, the unique `(tenant_id, application_id)`, and `@Check` for provider mode, acceptance channel, tenor ≥ 1, and the three null-or-set rules. Verify: typecheck passes.
- [ ] 1.2 Run `migration:run` first, then generate `CreateOffers` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateOffers`. Check that it creates only `offers` with its constraints. Verify: `migration:run` applies it on `whitebank_lending_20`.
- [ ] 1.3 Create the DTOs in `apps/api/src/self-service/offers.controller.ts`: `AcceptOfferDto` (design decision 6), `OfferDto` and `OfferAcceptanceDto` (design decision 7), each with explicit `@nestjs/swagger` decorators (ADR-0004 R3). Verify: typecheck passes.

## 2. Implementation

- [ ] 2.1 Create `apps/api/src/self-service/offers.service.ts`:
  - the `DecisionMade` subscriber `self-service.offers` per design.md "Subscriber", with in-flight tracking awaited in `beforeApplicationShutdown`;
  - `ensureQuoted` per design decision 2;
  - `get(tenantId, customerRef, applicationId)`;
  - `accept(...)` per design decisions 5 and 6, publishing `OfferAccepted` only when the conditional update returned a row;
  - `DISCLOSURE_VERSION = 'TIL-PH-2026.1'`.

  Verify: lint and typecheck pass.

- [ ] 2.2 Add the routes to `offers.controller.ts` under `@Channel()` `@Controller('applications')`:
  - `GET :id/offer` → 200, with 404 and 503 documented;
  - `POST :id/offer/acceptance` → 201 for the first acceptance and 200 for a repeat, with 400, 404, 422 and 503 documented.

  Use `ParseUUIDPipe({ errorHttpStatusCode: 404 })`. Verify: lint and typecheck pass.

- [ ] 2.3 Create `self-service.module.ts` and `index.ts` (exporting `SelfServiceModule`), import `IntakeModule`, `ProductsModule`, `IntegrationHubModule` and the `Offer` repository as the modules need, and register the module in `app.module.ts`. Verify: lint, including module boundaries, and `pnpm --filter @whitebank-lending/api test` pass.
- [ ] 2.4 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the two routes and their schemas.

## 3. Scenarios (`apps/api/test/self-service-offer-acceptance.e2e-spec.ts`)

Boot `AppModule` with `configureApp`. Each test creates fresh random tenants with `PL` version 1 (core `SIM-PL`, fee 1500.00, limit 300000.00, rates A 14.40 … E 24.00, `live`) and `PL` rule set version 1, inserted through the entities. It gets a channel token as `intake-application-submission.e2e-spec.ts` does, and submits through `POST /v1/applications` with the persona as `X-Customer-Ref`, so the real pipeline decides. It polls `GET …/offer` until the offer appears, or `DecisionsService.findByApplication` until the decision appears. It collects `OfferAccepted` with its own subscriber. "No event" checks wait a short settle time.

- [ ] 3.1 Add the e2e test `F1 approval gets an offer with core's exact figures`. Verify: it passes.
- [ ] 3.2 Add the e2e test `A second approval does not replace the offer`, which publishes the second `DecisionMade` with `app.get(EventBus)`. Verify: it passes.
- [ ] 3.3 Add the e2e test `Referred and declined applications have no offer`. Verify: it passes.
- [ ] 3.4 Add the e2e test `Another tenant or borrower cannot read or accept the offer`. Verify: it passes.
- [ ] 3.5 Add the e2e test `Core outage returns 503 and records no acceptance`. Use a product version with core product `SIM-OUTAGE`, submit as `SYN-CUST-OUTAGE`, and wait for its (referred) decision. Then publish `DecisionMade` `approved` with terms 150000.00/24/14.40 through `EventBus`, and poll until the offer row exists. Verify: it passes.
- [ ] 3.6 Add the e2e test `Acceptance without acknowledgment is refused`. Verify: it passes.
- [ ] 3.7 Add the e2e test `Acceptance of another disclosure version is refused`. Verify: it passes.
- [ ] 3.8 Add the e2e test `Borrower accepts the offer`. Verify: it passes.
- [ ] 3.9 Add the e2e test `Repeating the acceptance changes nothing`. Verify: it passes.

## 4. Docs and integration check

- [ ] 4.1 Amend `docs/adr/0003-core-boundary-and-money.md` R1 and its status line per design decision 8. Verify: `pnpm format:check` passes.
- [ ] 4.2 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Check that the workflow and decisioning suites still pass with self-service subscribed. Verify: both commands exit 0.
