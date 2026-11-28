# Tasks

## 1. Schema and contract

- [x] 1.1 Create `apps/api/src/intake/application.entity.ts` with `Application` and `ConsentRecord` (columns, unique constraints, composite foreign key with `ON DELETE CASCADE` and `@Check` constraints per design.md "Tables", `numericTransformer` on both money columns). Verify: typecheck passes.
- [x] 1.2 Run `migration:run` first, then generate `CreateApplications` with `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateApplications`. Check that it creates only the two tables, their unique constraints, the foreign key and every CHECK. Verify: `migration:run` applies it on `whitebank_lending_16`.
- [x] 1.3 Create `intake.service.ts` (`CONSENT_TYPES`, input and `ApplicationRecord` types, `submit` and `get` per design.md "Service"), `intake.controller.ts` (`SubmitApplicationDto` and nested DTOs, the past-date `birthDate` validator, `ApplicationDto`, both routes per design.md "HTTP"), `intake.module.ts` and `index.ts`. Register `IntakeModule` in `app.module.ts`. Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: lint (including boundaries) and typecheck pass, and the `openapi.json is up to date` test passes.

## 2. Scenarios (`apps/api/test/intake-application-submission.e2e-spec.ts`)

Set up per design.md "Tests". Each test is named exactly after its Scenario.

- [x] 2.1 Add the e2e test `Valid submission returns the application`. Verify: it passes.
- [x] 2.2 Add the e2e test `Submission publishes ApplicationSubmitted`: one event, this tenant, payload fields as the spec lists, with `amount` a Decimal equal to 150000. Verify: it passes.
- [x] 2.3 Add the e2e test `Amount sent as a JSON number is rejected`: 400, `errors` mentions `amount`, no `applications` row for the tenant, no event. Verify: it passes.
- [x] 2.4 Add the e2e test `Future birth date is rejected`. Verify: it passes.
- [x] 2.4a Add the e2e test `Missing applicant is rejected` (code review: a missing nested object returned 500). Verify: it passes.
- [x] 2.5 Add the e2e test `Amount outside the product range is rejected`: 422, `detail` contains `amount`, no row, no event. Verify: it passes.
- [x] 2.6 Add the e2e test `Tenor outside the product range is rejected`. Verify: it passes.
- [x] 2.7 Add the e2e test `Unknown product code is rejected`. Verify: it passes.
- [x] 2.8 Add the e2e test `Another tenant's product is not accepted`: `XL` inserted only for the second tenant, no row for either tenant. Verify: it passes.
- [x] 2.9 Add the e2e test `Zero declared income is rejected`. Verify: it passes.
- [x] 2.10 Add the e2e test `Application is pinned to the published version`: a tenant with `PL` v1 and v2, submit, insert v3, then read. Both show version 2. Verify: it passes.
- [x] 2.11 Add the e2e test `Missing credit-check consent is rejected`: 422, `detail` contains `credit_check`, no application or consent row, no event. Verify: it passes.
- [x] 2.12 Add the e2e test `Duplicate consent type is rejected`. Verify: it passes.
- [x] 2.13 Add the e2e test `Stored consent has terms version, time and channel`: channel `web`, `credit_check` with `CC-2026.1`, and `recordedAt` between timestamps taken before and after the POST. Verify: it passes.
- [x] 2.14 Add the e2e test `Borrower reads their application`: GET body equals the POST body. Verify: it passes.
- [x] 2.15 Add the e2e test `Another tenant's client gets 404`. Verify: it passes.
- [x] 2.16 Add the e2e test `Another borrower gets 404`: same client, `X-Customer-Ref: SYN-CUST-002`. Verify: it passes.
- [x] 2.17 Add the e2e test `Application is read in-process by its tenant only`: `app.get(IntakeService).get(tenant, id)` returns three consents, and `get(otherTenant, id)` is `null`. Verify: it passes.

## 3. Docs

No repo doc lists API routes or modules beyond AGENTS.md's module table, which already names `intake`. `openapi.json` (1.3) is the doc change.

## 4. Integration check

- [x] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
