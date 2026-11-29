# Tasks

## 1. Contracts

- [ ] 1.1 In `platform/auth.ts`, export `simulatedIdentityEnabled()` (re-exported from `platform/index.ts`) and make `requireSimulatedIdentity` in `auth.controller.ts` use it (design decision 2). Verify: the `platform-staff-identity` suite still passes.
- [ ] 1.2 In `workflow`, add `SIMULATED_ACTIONS` (`upload-statements`, `accept-offer`, `sign`), the `SimulatedAction` type and `simulatedActionFor(c)` (design decision 4), exported from `workflow/index.ts`. Add `simulatedBorrowerAction` (enum, nullable) to `CaseDetailDto` and set it in `GET /v1/cases/{id}`. Verify: typecheck passes.
- [ ] 1.3 In `documents`, add `SimulatedBorrowerActionDto` (`action`: `@IsString() @IsNotEmpty()`, documented with the enum). Verify: typecheck passes.

## 2. Implementation

- [ ] 2.1 In `cases.service.ts`, give `fulfilRequest` an optional `borrowerAction` that defaults to `Uploaded bank statements in the app`, and add `noteBorrower(tenantId, applicationId, action)` (design decision 8). Verify: the `documents-statement-upload` suite still passes.
- [ ] 2.2 In `statements.service.ts`, give `upload` an optional `simulatedBy` that it passes as `Uploaded bank statements · simulated by <name>` (design decision 5). Verify: typecheck passes.
- [ ] 2.3 Add `documents/simulated-borrower.controller.ts`: `SIMULATED_STATEMENTS`, the check order of design decision 3, and the upload, accept and sign branches of decisions 5–7, answering 204 with documented 400, 403, 404, 409, 422 and 503 responses. Register it in `documents.module.ts`. Verify: lint, including module boundaries, and typecheck pass.
- [ ] 2.4 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the route, its DTO and `simulatedBorrowerAction`.
- [ ] 2.5 After `pnpm --filter @whitebank-lending/staff gen:api`, add the `simulateBorrower` server action to `case/[id]/actions.ts` and `components/simulated-borrower-card.tsx`. Render the card after `NextAction` for branch, officer or approver when `simulatedBorrowerAction` is set (design decision 11). Verify: staff lint, typecheck and build pass.

## 3. API scenarios (`apps/api/test/documents-simulated-borrower.e2e-spec.ts`)

Set up with `statementWorld()` as design decision 12 describes. `afterAll` deletes the test tenants' rows.

- [ ] 3.1 Add the e2e test `Officer simulates the borrower's upload`. Verify: it passes.
- [ ] 3.2 Add the e2e test `Approver simulates the borrower accepting the offer`. Verify: it passes.
- [ ] 3.3 Add the e2e test `Approver simulates the borrower signing`. Verify: it passes.
- [ ] 3.4 Add the e2e test `An action that does not apply returns 409`. Verify: it passes.
- [ ] 3.5 Add the e2e test `An unknown action returns 422`. Verify: it passes.
- [ ] 3.6 Add the e2e test `In production the endpoint returns 404 and no action is offered`. Verify: it passes, and `NODE_ENV` is restored afterwards.
- [ ] 3.7 Add the e2e test `Without simulated identity the endpoint returns 404`. Verify: it passes, and `IDENTITY_MODE` is restored afterwards.
- [ ] 3.8 Add the e2e test `Compliance cannot simulate`. Verify: it passes.
- [ ] 3.9 Add the e2e test `Another tenant's case returns 404`. Verify: it passes.
- [ ] 3.10 Add the e2e test `The history shows each simulated step labelled as simulated`. Verify: it passes.
- [ ] 3.11 Add the e2e test `The simulated action follows the case's state`. Verify: it passes.
- [ ] 3.12 Add the e2e test `F2 runs end to end with simulated borrower steps`, with booking and checker as in `workflow-credit-approval`'s F2 test. Verify: it passes.

## 4. Staff scenarios (`apps/staff/e2e/documents-simulated-borrower.spec.ts`)

- [ ] 4.1 Add `offeredApplicant(request)` to `apps/staff/e2e/applicants.ts`: it submits `SYN-F1-PRIME` and polls the channel offer until it returns 200, then returns the applicant's name. Verify: lint passes.
- [ ] 4.2 Add the Playwright test `Officer simulates the upload from the case screen`. Verify: it passes twice in a row.
- [ ] 4.3 Add the Playwright test `Approver simulates acceptance and signing from the case screen`. Verify: it passes twice in a row.
- [ ] 4.4 Add the Playwright test `The card is hidden when no action applies`. Verify: it passes.

## 5. Integration check

- [ ] 5.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
