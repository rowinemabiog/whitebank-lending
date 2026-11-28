# Tasks

## 1. Contracts and schema

- [x] 1.1 In `apps/api/src/integration-hub/core-banking/core-banking.ts`, add `KycStatus`, `DepositAccount`, `CoreCustomer` and `abstract getCustomer(cif): Promise<CoreCustomer | null>` per design.md "Core client". Export the three types from `integration-hub/index.ts`. Verify: typecheck reports only the missing `getCustomer` in `SimulatedCoreBanking`.
- [x] 1.2 In `simulated/personas.ts`, add the optional `core` block to `Persona` and fill it on `SYN-F1-PRIME` per design.md "Simulated core". In `SimulatedCoreBanking`, add `getCustomer`: `SYN-OUTAGE` throws `CoreUnavailable`, a persona with a `core` block returns it with `providerMode: 'simulated'` and `cif`, and anything else returns `null`. Verify: typecheck passes.
- [x] 1.3 Add `coreCustomerId`, `coreKycStatus`, `coreProviderMode` and `fieldsFromCore` columns and the four `@Check` constraints to `Application` per design.md "Table change". Run `migration:run` first, then `migration:generate src/db/migrations/LinkApplicationsToCore`. Check the migration adds only those columns and constraints. Verify: `migration:run` applies it on `whitebank_lending_17`.
- [x] 1.4 In `intake.controller.ts`, add the optional `cif` to `SubmitApplicationDto` and the four fields to `ApplicantViewDto` and `toDto`. Create `customers.controller.ts` with `CifParams`, `DepositAccountDto`, `CustomerPrefillDto` and `GET customers/:cif/prefill` (`@Channel()`, Swagger 200/400/404/503). Register it in `IntakeModule`, which now imports `IntegrationHubModule`. Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: lint and typecheck pass, and the `openapi.json is up to date` test passes.

## 2. Implementation

- [x] 2.1 In `CustomersController.prefill`, call `CoreBankingClient.getCustomer`. Map `null` to 404 `Customer not found`, and let `CoreUnavailable` propagate. Verify: typecheck passes.
- [x] 2.2 In `IntakeService`, add `cif?` to `SubmitApplicationInput` and the four fields to `ApplicationRecord`. After the product checks, when `cif` is set, look up core: `null` → 422 naming `cif`. Compute `fieldsFromCore` in design order and store the four core columns in the insert. Pass `body.cif` from the controller. Verify: the existing `intake-application-submission` e2e suite still passes.

## 3. Scenarios (`apps/api/test/intake-customer-prefill.e2e-spec.ts`)

Boot `AppModule` and use fresh random tenants with their own synthetic `PL` and channel client, as `intake-application-submission.e2e-spec.ts` does. Collect `ApplicationSubmitted` from the `EventBus`.

- [x] 3.1 Add the e2e test `Known CIF returns the profile labelled simulated`. Verify: it passes.
- [x] 3.2 Add the e2e test `Unknown CIF returns 404`. Verify: it passes.
- [x] 3.3 Add the e2e test `Malformed CIF is rejected` (path `SYN%20F1%3B`). Verify: it passes.
- [x] 3.4 Add the e2e test `Pre-fill during a core outage returns 503`. Verify: it passes.
- [x] 3.5 Add the e2e test `Submission with a CIF during a core outage returns 503`. Verify: it passes.
- [x] 3.6 Add the e2e test `Application with a CIF stores the core link`. Verify: it passes.
- [x] 3.7 Add the e2e test `A field the borrower changed is not marked as from core`. Verify: it passes.
- [x] 3.8 Add the e2e test `Unknown CIF on submission is rejected`. Verify: it passes.
- [x] 3.9 Add the e2e test `New-to-bank application without a CIF is unchanged`. Verify: it passes.
- [x] 3.10 Add the e2e test `Another tenant's client cannot read the core link`. Verify: it passes.

## 4. Docs and integration check

- [x] 4.1 In `docs/integration-hub.md`, note that core banking's `core` persona block is plain data that `getCustomer` returns, that an unknown CIF is `null` (not a neutral answer), and that `SYN-OUTAGE` raises `CoreUnavailable`. Verify: `pnpm format:check` passes.
- [x] 4.2 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
