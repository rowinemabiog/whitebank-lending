# Tasks

## 1. Schema and contract

- [x] 1.1 Create `apps/api/src/workflow/case.entity.ts` with `Case`, `CaseActivity`, `CASE_STAGES`, `CaseStage` and `CLOSED_STAGES` (columns, unique constraints, composite foreign key, indexes and `@Check` constraints per design.md "Tables"; `numericTransformer` on `amount`). Verify: typecheck passes.
- [x] 1.2 Run `migration:run` first (the worktree database must be current), then generate `CreateCases` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateCases`. Check it creates both tables, the unique constraints, the `(case_id, tenant_id)` foreign key with `ON DELETE CASCADE`, both indexes and every CHECK, and nothing else. Verify: `migration:run` applies it on `whitebank_lending_15`.
- [x] 1.3 Create `cases.controller.ts` with `ListCasesQuery`, `CaseDto`, `CaseActivityDto` and `CaseDetailDto`, plus the two GET routes per design.md "HTTP", fully documented with `@nestjs/swagger`. Create `workflow.module.ts` (imports `ProductsModule`) and `index.ts`. Register `WorkflowModule` in `app.module.ts`. Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: lint and typecheck pass, and the `openapi.json is up to date` test passes.

## 2. Implementation

- [x] 2.1 Create `cases.service.ts`. It subscribes to the six events (every event but `ScreeningMatchFound`) as `workflow.cases` through one serial promise chain, with a `ponytail:` ceiling comment. It holds the transitions from the spec, creates the case and its activity in one transaction, and moves the stage with `SELECT … FOR UPDATE` plus an activity row in one transaction. It logs the warning without payload values. `list(tenantId, status)` returns newest first, and `get(tenantId, id)` returns activity oldest first. Product names come from `ProductsService.list`, falling back to the code. Use the action text from design.md "Activity actions". Verify: lint and typecheck pass.
- [x] 2.2 Add the five demo cases and their activity to `seedDemoData` in `apps/api/src/db/seed.ts` per design.md "Demo seed" (fixed application ids, activity inserted only when the case row is new, safe to run again). Add `node dist/db/seed.js` after `migration:run` in the API webServer command of `apps/staff/playwright.config.ts`. Verify: `db:seed` runs twice and leaves exactly five seeded cases.
- [x] 2.3 Create `apps/staff/components/tabs.tsx` (link tabs, selected tab styled like the prototype `.tabs`, `aria-current="page"` on the selected one) and `apps/staff/components/stage-pill.tsx` (label and tone per design.md "Staff screen"). Verify: staff lint and typecheck pass.
- [x] 2.4 Create `apps/staff/app/(shell)/apps/page.tsx` and `loading.tsx` per design.md "Staff screen": role check and redirect, `status` from search params (default `open`), the five columns, and "No applications" when the list is empty. Verify: staff typecheck and build pass.

## 3. API Scenarios (`apps/api/test/workflow-case-tracking.e2e-spec.ts`)

Boot `AppModule` with `IDENTITY_MODE=simulated`. Publish events with `app.get(EventBus).publish(...)` and poll the API until the expected state (or a short settle wait for "changes nothing" Scenarios). Create event-driven cases only in fresh random tenants with their own inserted `officer` staff user, and delete them in `afterEach`. Seeded-data Scenarios sign in as the seeded users.

- [x] 3.1 Add the e2e test `Submitted application creates a case`. Verify: it passes.
- [x] 3.2 Add the e2e test `Duplicate submission does not create a second case`. Verify: it passes.
- [x] 3.3 Add the e2e test `Approve moves the case to Offer`. Verify: it passes.
- [x] 3.4 Add the e2e test `Refer moves the case to Review`. Verify: it passes.
- [x] 3.5 Add the e2e test `Decline closes the case`. Verify: it passes.
- [x] 3.6 Add the e2e test `A later decision moves a referred case`. Verify: it passes.
- [x] 3.7 Add the e2e test `An approved case moves through to Disbursed`. Verify: it passes.
- [x] 3.8 Add the e2e test `An out-of-order event changes nothing`, spying on `Logger.prototype.warn` for the warning content. Verify: it passes.
- [x] 3.9 Add the e2e test `Another tenant's event does not move the case`. Verify: it passes.
- [x] 3.10 Add the e2e test `Each transition logs a System activity with stage before and after`. Verify: it passes.
- [x] 3.11 Add the e2e test `Open list excludes closed cases`. Verify: it passes.
- [x] 3.12 Add the e2e test `All list returns every case`. Verify: it passes.
- [x] 3.13 Add the e2e test `Unknown status is refused`. Verify: it passes.
- [x] 3.14 Add the e2e test `The collections role gets 403`. Verify: it passes.
- [x] 3.15 Add the e2e test `Unauthenticated case request is refused`. Verify: it passes.
- [x] 3.16 Add the e2e test `Another tenant's cases are never listed`. Verify: it passes.
- [x] 3.17 Add the e2e test `Unknown case returns 404`. Verify: it passes.
- [x] 3.18 Add the e2e test `Demo seed runs again without duplicate cases`. Verify: it passes.

## 4. Screen Scenarios (`apps/staff/e2e/workflow-case-tracking.spec.ts`)

- [x] 4.1 Add the Playwright test `All applications shows in-progress cases`. Verify: it passes.
- [x] 4.2 Add the Playwright test `Closed tab shows declined and disbursed cases`. Verify: it passes.
- [x] 4.3 Add the Playwright test `All tab shows every case`. Verify: it passes.

## 5. Docs and integration check

No repo doc lists modules, routes or screens. `openapi.json` (1.3) is the only doc change.

- [x] 5.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
