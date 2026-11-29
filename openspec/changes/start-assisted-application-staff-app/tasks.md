# Tasks

## 1. Contracts

- [x] 1.1 Migrate first (`pnpm --filter @whitebank-lending/api migration:run`), then add `purpose`, `assistedByUserId` and `assistedByName` with both checks to `Application` (design decision 7), and generate `AddAssistedIntake` with `migration:generate`. Verify: the migration holds only those columns and checks, and `migration:run` applies it.
- [x] 1.2 Add the optional `assistedByName?: string` to the `ApplicationSubmitted` payload in `common/events.ts` (design decision 6). Verify: typecheck passes.
- [x] 1.3 Add `purpose` to `SubmitApplicationDto` and `ApplicationDto`, add `AssistedApplicationDto` and `SyntheticCustomerDto` (design decisions 4 and 8), and add `purpose` to the case detail's application DTO. Verify: typecheck passes.

## 2. Personas and gate (`integration-hub`)

- [x] 2.1 Reword the `SYN-F1-PRIME` and `SYN-F2-THIN` labels, add `SYN-F2-THIN`'s core profile, and add `SYN-BUREAU-OUTAGE` (design decision 2). Verify: `simulated-core-banking.spec.ts` and the bureau, KYC, AML, fraud and income unit tests pass.
- [x] 2.2 Add `syntheticCoreCustomers()` and `simulatedCoreEnabled()`, exported from `integration-hub/index.ts` (design decision 3). Verify: lint, including module boundaries, passes.
- [x] 2.3 Add the e2e test `Bureau outage persona fails only the bureau` to `apps/api/test/integration-hub-credit-bureau.e2e-spec.ts`. Verify: it passes.

## 3. Intake

- [x] 3.1 Extend `IntakeService.submit` with channel `branch`, `purpose` and `assistedBy`: store them, return `purpose` in `ApplicationRecord`, and put the display name in the event as `assistedByName` (design decision 6). Verify: the `intake-application-submission` and `intake-customer-prefill` suites still pass.
- [x] 3.2 Pass `purpose` through `ApplicationsController.submit` and `toDto`. Add the e2e tests `Purpose is stored and read back` and `Purpose over 200 characters is rejected` to `intake-application-submission.e2e-spec.ts`. Verify: they pass.
- [x] 3.3 Open `prefill` to staff with `@StaffOrChannel('branch', 'officer')`, keeping the channel behavior (design decision 5). Add the e2e tests `Officer reads the thin-file customer's pre-fill`, `Approver cannot read a pre-fill` and `Compliance reads a pre-fill` to `intake-customer-prefill.e2e-spec.ts`. Verify: they pass, and the suite's existing channel tests still pass.
- [x] 3.4 Add `intake/assisted-intake.controller.ts` with `GET synthetic-customers` and `POST assisted-applications` (design decision 4), and register it in `intake.module.ts`. Verify: lint and typecheck pass.

## 4. Workflow

- [x] 4.1 In `CasesService.open`, use `p.assistedByName ?? 'System'` as the creation actor (design decision 9). Add the e2e test `Staff-assisted creation names the staff user` to `workflow-case-tracking.e2e-spec.ts`. Verify: it passes.
- [x] 4.2 Return the application's `purpose` on case detail. Add the e2e test `Case detail shows the loan purpose` to `workflow-case-view.e2e-spec.ts`. Verify: it passes.
- [x] 4.3 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the two routes, their DTOs, `purpose`, and the staff security on pre-fill.

## 5. API scenarios (`apps/api/test/intake-assisted-application.e2e-spec.ts`)

Officer, approver and compliance users and sessions in two test tenants, as in `documents-simulated-borrower.e2e-spec.ts`. The pipeline Scenarios use the seeded tenant and the seeded `officer`. `afterAll` deletes the rows the tests created.

- [x] 5.1 Add the e2e test `Officer lists the synthetic customers`. Verify: it passes.
- [x] 5.2 Add the e2e test `In production the synthetic customer list returns 404`. Verify: it passes, and `NODE_ENV` is restored afterwards.
- [x] 5.3 Add the e2e test `Officer submits an assisted application for the prime customer`. Verify: it passes.
- [x] 5.4 Add the e2e test `Assisted submission follows the product rules`. Verify: it passes.
- [x] 5.5 Add the e2e test `Assisted submission without a CIF is rejected`. Verify: it passes.
- [x] 5.6 Add the e2e test `Assisted submission without consent is rejected`. Verify: it passes.
- [x] 5.7 Add the e2e test `Prime customer is auto-approved`. Verify: it passes.
- [x] 5.8 Add the e2e test `Thin-file customer is referred`. Verify: it passes.
- [x] 5.9 Add the e2e test `Bureau outage customer goes to manual review`. Verify: it passes.
- [x] 5.10 Add the e2e test `The same customer can be submitted again`. Verify: it passes.
- [x] 5.11 Add the e2e test `Approver cannot list or submit`. Verify: it passes.
- [x] 5.12 Add the e2e test `Another tenant does not see the assisted application`. Verify: it passes.
- [x] 5.13 Add the e2e test `Compliance can list but not submit`. Verify: it passes.

## 6. Staff app

- [x] 6.1 After `pnpm --filter @whitebank-lending/staff gen:api`, give `PageHeader` an optional `action` slot, and show the "New assisted application" link on All applications for `branch` or `officer` (design decision 11). Verify: staff lint and typecheck pass.
- [x] 6.2 Add `app/(shell)/new-app/page.tsx`, `loading.tsx` and `actions.ts`, and `components/assisted-application-form.tsx` (design decision 10). Verify: staff lint, typecheck and build pass.
- [x] 6.3 Add the Purpose row to the case screen (design decision 12). Verify: staff typecheck passes.

## 7. Staff scenarios (`apps/staff/e2e/intake-assisted-application.spec.ts`)

- [x] 7.1 Add the Playwright test `Officer starts an F1 application from the staff app`. Verify: it passes twice in a row.
- [x] 7.2 Add the Playwright test `Thin-file customer opens a referred case`. Verify: it passes.
- [x] 7.3 Add the Playwright test `Bureau outage customer opens a case in review`. Verify: it passes.
- [x] 7.4 Add the Playwright test `Submitting without consent shows the error`. Verify: it passes.
- [x] 7.5 Add the Playwright test `Approver sees no New assisted application button`. Verify: it passes.

## 8. Integration check

- [x] 8.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- Spec review, code review, manual test of F1, F2 and the bureau outage in the staff app, then archive and open the PR.
