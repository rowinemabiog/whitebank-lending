# Integration hub: adding a provider adapter

Every external service lending calls (core banking, credit bureau, KYC, AML, fraud, income verification, e-signature, bank statement analysis) goes through `apps/api/src/integration-hub/`. Other modules inject a category's client class from `integration-hub/index.ts` and never see which provider is behind it (`LND-IH-001`, ADR-0001 R2). `credit-bureau/` is the reference category: copy it. `kyc/`, `aml/`, `fraud/`, `income-verification/`, `esignature/` and `statement-analysis/` follow the same layout.

## Layout

```
integration-hub/
  index.ts                     public surface: clients, result types, ProviderUnavailable, conformance suites
  integration-hub.module.ts    one spread per category in `providers`, one entry in `exports`
  provider-mode.ts             resolveMode(envVar), configuredMode(category), timeoutMs(envVar)
  provider-unavailable.ts      ProviderUnavailable, withTimeout
  simulated/personas.ts        synthetic personas shared by every simulator, one block per category
  simulated/simulate.ts        simulate(behaviour, category, malformed): a persona block's delay and failure mode
  <category>/
    <category>.ts              contract: abstract client class (the DI token), result types, reportProblems
    simulated-<category>.ts    simulator driven by the persona block
    guarded-<category>.ts      timeout + contract check around any provider
    <category>.providers.ts    factory provider array: mode, timeout, guarded provider
    <category>.conformance.ts  run<Category>Conformance(client, subjects, expectedMode) → failures
```

## Recipe

1. **Contract.** An abstract class with async methods taking one inquiry object. Every result carries `providerMode`. Money is `Decimal` (ADR-0003 R2). Add a `reportProblems(value): string[]` that names each way a reply breaks the contract.
2. **Personas.** Add an optional block for the category to `Persona` in `simulated/personas.ts`, and fill it on the personas that need it (delay, `fail: 'outage' | 'timeout' | 'malformed'`, or a result). Use synthetic `SYN-…` refs and invented labels only (PRD 9.5).
3. **Simulator.** Read the persona block, through `simulate()` when it is a `Behaviour<R>`. An unknown ref gets the category's neutral answer (a bureau gives a no-hit; KYC a pass, AML a clear, fraud a low risk). Label every result `simulated`.
4. **Guard.** Wrap the provider so every call goes through `withTimeout(() => inner.<method>(…), ms, '<category>')` and the contract check. A timeout, a thrown error or an off-contract reply becomes `ProviderUnavailable(category, reason)`, which callers catch to fall back (for example, refer to a human) (`LND-IH-003`). Never inject an unguarded provider. A caller error is not an outage: `esignature/` lets `EnvelopeNotFound` through its guard instead of turning it into `ProviderUnavailable`.
5. **Provider array.** A factory that calls `resolveMode('<CATEGORY>_MODE')` and `timeoutMs('<CATEGORY>_TIMEOUT_MS')`, throws `no <mode> <label> provider yet` for a mode it has no provider for, and returns the guarded provider. Add both env vars to `apps/api/.env.example`. The env var must be the category in upper snake case, because `configuredMode(category)` derives it to label an unavailable check with its mode (`LND-IH-008`).
6. **Module.** Add `...<category>Providers` to `providers` and the client class to `exports` in `integration-hub.module.ts`. Export the public names from `index.ts`.
7. **Conformance.** A function that takes a client, the subjects it answers for each case, and the expected mode, and returns the failures (`LND-IH-009`). It must not rely on failure personas, because sandbox and live providers have none. Every provider must pass it before it is enabled; today that gate is CI. Run it on the raw provider to see each contract break by field (behind the guard they collapse into one `malformed` failure), and once on the injected client to prove the wiring.
8. **Tests.** `apps/api/test/integration-hub-<category>.e2e-spec.ts`, one test per Scenario, against the booted `AppModule`. Include the mode refusals and a deliberately broken provider fixture that the conformance suite fails.

## Core banking

Core banking (`core-banking/`) predates this recipe and has no guard or conformance suite yet. Its persona block `core` is plain data, not a `Behaviour<R>`: `getCustomer(cif)` treats the persona key as the CIF and returns the block labelled `simulated`. An unknown CIF returns `null`, not a neutral answer. `SYN-OUTAGE` raises `CoreUnavailable`, as the reserved product `SIM-OUTAGE` does for quotes. `createLoanAccount` and `disburse` are idempotent by the caller's key with no stored state: each reference is derived from the key (`SIM-LN-…`, `SIM-DSB-…`), so the same key always returns the same account or disbursement (`LND-BKG-004`). The reserved settlement account `SYN-ACCT-OUTAGE` makes `createLoanAccount` raise `CoreUnavailable`. `createLoanAccount` also returns the repayment schedule: the lines of its own `quote()` for the same terms, with due dates counted monthly from the request's `valueDate` (clamped to month end) and rolled past weekends and the fixed-date PH regular holidays, core's own calendar rather than the tenant's (`dueDates`).

Every persona with a `core` block is listed by `syntheticCoreCustomers()` (CIF, name and `label`), which feeds the staff synthetic-customer picker (`GET /v1/synthetic-customers`). Its `label` is the scenario shown to staff, so keep it short and user-facing. `simulatedCoreEnabled()` gates that list: it is off in production and whenever core banking is not `simulated`.

## Provider mode

Mode is deployment configuration per category (`simulated`, `sandbox`, `live`), never tenant configuration (ADR-0002 R2). Outside production it defaults to `simulated`; production must set it; `live` never starts outside production (`LND-IH-008`). Per-tenant provider selection and credentials (`LND-IH-002`) are not built yet.
