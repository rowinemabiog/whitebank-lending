# Tasks

## 1. Contracts

- [ ] 1.1 Export `REASONS` from `apps/api/src/ai-scoring/index.ts`. In `apps/api/src/decisioning/`, add and export from `index.ts` `borrowerReasons(codes)` per design decision 5. Verify: lint (module boundaries) and typecheck pass.
- [ ] 1.2 In `apps/api/src/workflow/cases.service.ts`, add `stageOf(tenantId, applicationId): Promise<CaseStage | null>`. Export `CasesService` from `WorkflowModule` and from `workflow/index.ts` (design decision 1). Verify: typecheck passes.
- [ ] 1.3 Create `ApplicationStatusDto` and its next-action and reason DTOs in `apps/api/src/self-service/application-status.controller.ts`, with explicit `@nestjs/swagger` decorators (design decision 4). Verify: typecheck passes.

## 2. Implementation

- [ ] 2.1 Create `apps/api/src/self-service/application-status.service.ts` with the stage mapping constant (design decision 3) and `get(tenantId, customerRef, applicationId)`. It returns null when `IntakeService.get` misses or the customer reference differs. It treats no case as `submitted`, and reads `DecisionsService.findByApplication` only when declined. Verify: lint and typecheck pass.
- [ ] 2.2 Add `GET :id/status` to `ApplicationStatusController` under `@Channel()` `@Controller('applications')`: 200, with 404 documented (design decision 7). Register the controller and service in `SelfServiceModule`, and import `WorkflowModule` and `DecisioningModule`. Verify: lint and typecheck pass, and `pnpm --filter @whitebank-lending/api test` passes.
- [ ] 2.3 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the route and its schemas.

## 3. Scenarios (`apps/api/test/self-service-application-status.e2e-spec.ts`)

Boot `AppModule` with `configureApp`. Set up fresh random tenants with `PL` version 1 and `PL` rule set version 1, and a channel client, as `self-service-offer-acceptance.e2e-spec.ts` does. Submit through `POST /v1/applications` with the persona as `X-Customer-Ref`, and poll the status (or `DecisionsService.findByApplication`) until the decision has moved the case.

- [ ] 3.1 Add the e2e test `A submitted application shows being reviewed`. For "no case yet", insert an `Application` row for `SYN-CUST-WAIT` through the entity, without publishing an event. Verify: it passes.
- [ ] 3.2 Add the e2e test `An approved application shows its offer is ready`. Verify: it passes.
- [ ] 3.3 Add the e2e test `An accepted offer moves the status through to disbursed`. Accept through `POST …/offer/acceptance`, then publish `AgreementSigned`, `BookingSubmitted` and `LoanBooked` with `app.get(EventBus)`, polling the status after each. Verify: it passes.
- [ ] 3.4 Add the e2e test `F6 decline shows a respectful message and reason`. Verify: it passes.
- [ ] 3.5 Add the e2e test `Status holds no score, grade or sanctions wording`. Check the raw response text with case-insensitive matches. Verify: it passes.
- [ ] 3.6 Add the e2e test `Another tenant or borrower cannot read the status`. Verify: it passes.
- [ ] 3.7 Add the e2e test `Unknown application returns 404`. Verify: it passes.

## 4. Integration check

- [ ] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
