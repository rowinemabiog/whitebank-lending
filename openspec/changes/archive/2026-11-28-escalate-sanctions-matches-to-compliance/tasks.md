# Tasks

## 1. Schema and contract

- [x] 1.1 Add `readonly displayName: string` to `ScreeningMatchFound` in `apps/api/src/common/events.ts`, and publish `displayName: p.displayName` in `apps/api/src/decisioning/decision-pipeline.service.ts`. Verify: typecheck passes.
- [x] 1.2 Create `apps/api/src/compliance/aml-escalation.entity.ts` with `AmlEscalation`, `AML_ESCALATION_STATUSES` and `AmlEscalationStatus` (columns, unique constraint, index and both `@Check` constraints per design.md "Table"). Verify: typecheck passes.
- [x] 1.3 Run `migration:run` first (the worktree database must be current), then generate `CreateAmlEscalations` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateAmlEscalations`. Check it creates only `aml_escalations` with its unique constraint, index and the three CHECKs. Verify: `migration:run` applies it on `whitebank_lending_25`.
- [x] 1.4 Create `aml-escalations.controller.ts` with `AmlMatchDto`, `AmlEscalationDto`, `GET /v1/compliance/aml-escalations` and `POST /v1/compliance/aml-escalations/{id}/review` per design.md "HTTP", fully documented with `@nestjs/swagger` (200, 400, 401, 403, 404, 409). Create `compliance.module.ts` and `index.ts`, and register `ComplianceModule` in `app.module.ts`. Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: lint and typecheck pass, and the `openapi.json is up to date` test passes.

## 2. Implementation

- [x] 2.1 Create `aml-escalations.service.ts`: the `ScreeningMatchFound` subscription as `compliance.aml-escalations` with in-flight tracking and `beforeApplicationShutdown`, the `ON CONFLICT DO NOTHING` insert, `list(tenantId)` newest first, and `review(staff, id)` (tenant from `staff.tenantId`) as one conditional `UPDATE` and a re-read, followed by the 409/404 check, per design.md "Event handling" and "HTTP". Verify: lint and typecheck pass.
- [x] 2.2 Add the two demo escalations to `seedDemoData` in `apps/api/src/db/seed.ts` per design.md "Demo seed" (fixed ids, `ON CONFLICT … DO UPDATE` restoring status and review fields). Verify: `db:seed` runs twice and leaves exactly the two seeded escalations, Six `open`.
- [x] 2.3 Create `apps/staff/app/(shell)/aml/page.tsx` and `loading.tsx` per design.md "Staff screen": role check, the five columns plus the button column, the `review` server action with `revalidatePath('/aml')`, status labels and tones, and "No AML escalations" when empty. Run `gen:api` first. Verify: staff lint, typecheck and build pass.

## 3. API Scenarios (`apps/api/test/compliance-aml-escalations.e2e-spec.ts`)

Boot `AppModule` with `IDENTITY_MODE=simulated`. Event-driven Scenarios use fresh random tenants with their own inserted `compliance` staff user, publish through `app.get(EventBus)` and poll the list (or wait a short settle time for "changes nothing"). The sanctions-decline Scenario also inserts `PL` version 1 and rule set version 1 for its tenant through the entities, as the decisioning e2e does, and publishes `ApplicationSubmitted`. `afterEach` deletes the random tenants' escalations, decision records (trigger disabled in one transaction, as the decisioning e2e does), rule sets, products, cases and staff users. Seeded-data Scenarios sign in as the seeded users and run `seedDemoData` again in `afterAll` to restore Six.

- [x] 3.1 Add the e2e test `A sanctions decline opens one open escalation`. Verify: it passes.
- [x] 3.2 Add the e2e test `A repeated screening match does not open a second escalation`. Verify: it passes.
- [x] 3.3 Add the e2e test `Another tenant's screening match is not visible`. Verify: it passes.
- [x] 3.4 Add the e2e test `Compliance lists the demo escalations`. Verify: it passes.
- [x] 3.5 Add the e2e test `Another tenant's escalations are never listed`. Verify: it passes.
- [x] 3.6 Add the e2e test `Review records status, reviewer and time`. Verify: it passes.
- [x] 3.7 Add the e2e test `Reviewing an exported escalation is refused`. Verify: it passes.
- [x] 3.8 Add the e2e test `Unknown escalation returns 404`. Verify: it passes.
- [x] 3.9 Add the e2e test `Non-compliance roles get 403`. Verify: it passes.
- [x] 3.10 Add the e2e test `Unauthenticated escalation request is refused`. Verify: it passes.
- [x] 3.11 Add the e2e test `Demo seed restores the demo escalations`. Verify: it passes.
- [x] 3.12 In `apps/api/test/decisioning-decision-pipeline.e2e-spec.ts`, add the display name to the expected `ScreeningMatchFound` payload of `Sanctions persona is declined by knockout, not scored, and escalated`. Verify: it passes.

## 4. Screen Scenarios (`apps/staff/e2e/compliance-aml-escalations.spec.ts`)

Sign in as Diane Yu and open AML escalations from the navigation. Keep the tests in this order (design.md "Risks").

- [x] 4.1 Add the Playwright test `AML escalations shows open and exported escalations`. Verify: it passes.
- [x] 4.2 Add the Playwright test `Compliance marks an escalation reviewed and exported`. Verify: it passes.

## 5. Docs and integration check

No repo doc lists modules, routes or screens. `openapi.json` (1.4) is the only doc change.

- [x] 5.1 Comment on #19 that the `aml` screen shows the application id as plain text and the case screen should link it. Verify: the comment is posted.
- [x] 5.2 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
