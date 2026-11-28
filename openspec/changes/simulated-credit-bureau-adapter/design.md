# Design

## Context

`integration-hub` holds one category today, core banking (#5):

- an abstract-class contract that doubles as the DI token (`core-banking/core-banking.ts`);
- a simulator with one reserved outage code;
- a factory provider in `integration-hub.module.ts` that applies the four mode rules for `CORE_BANKING_MODE` inline.

There's no timeout, no reply check, no persona file and no conformance suite. Scenarios for capabilities with no HTTP endpoint are tested against the booted `AppModule` (`openspec/config.yaml`, rules.tasks). `apps/api/test/integration-hub-core-banking.e2e-spec.ts` already has a `startupError` helper for startup refusals. Requirements are in `specs/integration-hub-credit-bureau/spec.md`. Every decision below was settled in the #9 grill.

## Goals / Non-Goals

**Goals:**

- A pattern that a later category (KYC, AML, fraud, e-signature, income) copies with no new framework code. It needs its own folder, a contract, a simulator with persona blocks, a provider array and one line in the module.
- A provider failure never crashes a caller and never hangs past the timeout.

**Non-Goals:**

- Retries, circuit breakers, call logging, caching, costs (proposal, Out of scope).
- A generic `Adapter<TReq, TRes>` base class. Each category's contract is its own abstract class, as core banking's is.

## Decisions

### Files

| File (under `apps/api/src/integration-hub/`) | Holds                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `provider-mode.ts`                           | `ProviderMode` (moved here from `core-banking.ts`, which re-exports it), `resolveMode(envVar)` and `timeoutMs(envVar)`                           |
| `provider-unavailable.ts`                    | `ProviderUnavailable` and `withTimeout(work, ms, category)` (`work` is a thunk returning the provider's promise)                                 |
| `simulated/personas.ts`                      | `PERSONAS`: synthetic persona records keyed by ref, each with `label` and optional per-category blocks (`bureau?`)                               |
| `credit-bureau/credit-bureau.ts`             | `CreditBureauClient` (abstract class, DI token), `BureauInquiry`, `CreditReport`, `ActiveLoan` and `isCreditReport` (the runtime contract check) |
| `credit-bureau/simulated-credit-bureau.ts`   | `SimulatedCreditBureau`: reads the persona's `bureau` block                                                                                      |
| `credit-bureau/guarded-credit-bureau.ts`     | `GuardedCreditBureau`: timeout + contract check around any provider                                                                              |
| `credit-bureau/credit-bureau.providers.ts`   | `creditBureauProviders`: the factory provider array                                                                                              |
| `credit-bureau/credit-bureau.conformance.ts` | `runCreditBureauConformance(client, subjects)`                                                                                                   |
| `core-banking/core-banking.providers.ts`     | `coreBankingProviders`: the existing factory, moved out of the module and using `resolveMode`                                                    |
| `integration-hub.module.ts`                  | `providers: [...coreBankingProviders, ...creditBureauProviders]`                                                                                 |
| `index.ts`                                   | Adds `CreditBureauClient`, `CreditReport`, `ActiveLoan`, `BureauInquiry`, `ProviderUnavailable`, `runCreditBureauConformance`                    |

Tests: `apps/api/test/integration-hub-credit-bureau.e2e-spec.ts` (one test per Scenario) and `apps/api/test/fixtures/broken-credit-bureau.ts`.

### Contract: `pull({ subjectRef })` returning a discriminated union

```ts
abstract class CreditBureauClient {
  abstract pull(inquiry: BureauInquiry): Promise<CreditReport>;
}
interface BureauInquiry {
  subjectRef: string;
}
type CreditReport =
  | { outcome: 'no-hit'; providerMode: ProviderMode }
  | {
      outcome: 'hit';
      providerMode: ProviderMode;
      score: number | null; // integer 300–850; null = thin file
      activeLoans: ActiveLoan[];
      worstDelinquencyDays: number; // max DPD over last 24 months, 0 = never late
    };
interface ActiveLoan {
  productType: string;
  outstandingBalance: Decimal;
  monthlyInstallment: Decimal;
}
```

- The inquiry is an object, so identity fields can be added later without changing the method signature.
- A thin file is a hit with `score: null`, not a third outcome. Decisioning's thin-file trigger (`LND-DEC-006`) reads `score === null`.
- The loan amounts are `Decimal` (ADR-0003 R2), so debt-to-income can be computed later.

### Personas: one shared file, one block per category

```ts
interface BureauBehaviour {
  delayMs?: number;
  fail?: 'outage' | 'timeout' | 'malformed';
  report?: {
    score: number | null;
    activeLoans: { productType: string; outstandingBalance: string; monthlyInstallment: string }[];
    worstDelinquencyDays: number;
  };
}
interface Persona {
  label: string;
  bureau?: BureauBehaviour;
}
export const PERSONAS: Record<string, Persona>;
```

| Ref                | Bureau block                                                               |
| ------------------ | -------------------------------------------------------------------------- |
| `SYN-F1-PRIME`     | `delayMs: 150`, score 780, one `personal` loan 85000.00 / 4500.00, worst 0 |
| `SYN-F6-SANCTIONS` | score 690, one `credit-card` loan 32000.00 / 1600.00, worst 0              |
| `SYN-THIN-FILE`    | score null, no loans, worst 0                                              |
| `SYN-OUTAGE`       | `fail: 'outage'`                                                           |
| `SYN-TIMEOUT`      | `fail: 'timeout'`                                                          |
| `SYN-MALFORMED`    | `fail: 'malformed'`                                                        |

Amounts in the file are strings that the simulator turns into `Decimal`, so the file stays plain data. Refs are synthetic by name, and the labels carry no real names (PRD 9.5).

### Simulator behaviour

`SimulatedCreditBureau.pull` waits `delayMs` if set, then:

- `fail: 'outage'` throws `new ProviderUnavailable('credit-bureau', 'outage')`, as an adapter would on a 503 or a refused connection;
- `fail: 'timeout'` returns a promise that never settles, with no timer, so nothing keeps Jest alive;
- `fail: 'malformed'` returns `{ outcome: 'hit', providerMode: 'simulated', score: 'A+', activeLoans: [{ outstandingBalance: 85000 }] }` cast through `unknown`, the way a vendor's broken payload would arrive;
- a `report` returns a hit labelled `simulated`;
- an unknown ref, or a persona with no `bureau` block, returns a no-hit labelled `simulated`.

### Guard: one wrapper the module always applies

`GuardedCreditBureau extends CreditBureauClient` takes `(inner, ms)`. Its `pull` is: `withTimeout(() => inner.pull(q), ms, 'credit-bureau')` → `isCreditReport(result) ? result : throw new ProviderUnavailable('credit-bureau', 'malformed')`. Inside `withTimeout`:

- a `ProviderUnavailable` passes through unchanged;
- any other rejection becomes `ProviderUnavailable(category, 'outage')`;
- a timer that fires first rejects with `ProviderUnavailable(category, 'timeout')`;
- the timer is cleared in `finally`.

So every provider, including future sandbox and live ones, gets timeout and malformed protection without writing it. The simulator is never injected unwrapped.

### `reportProblems` and `isCreditReport`: a hand-written contract check

The guard checks that:

- `outcome` is `hit` or `no-hit`;
- `providerMode` is one of the three modes;
- for a hit, `score` is `null` or an integer from 300 to 850;
- `worstDelinquencyDays` is a non-negative integer;
- `activeLoans` is an array whose items have a non-empty string `productType`, and both amounts are `Decimal` instances that are finite, ≥ 0 and have at most 2 decimal places.

`reportProblems(value)` returns one message per broken field; `isCreditReport` is `reportProblems(value).length === 0`. It is about 25 lines and needs no dependency. The conformance suite reuses `reportProblems` so its failures name each field.

### `ProviderUnavailable`

```ts
class ProviderUnavailable extends ServiceUnavailableException {
  constructor(
    readonly category: string,
    readonly reason: 'timeout' | 'outage' | 'malformed',
  ) {
    super(`${category} provider is unavailable (${reason})`);
  }
}
```

It is a 503 problem details if it ever reaches HTTP, with no filter change (ADR-0004 R2). Callers fall back with `instanceof ProviderUnavailable`. `CoreUnavailable` stays as it is.

### Provider mode: shared `resolveMode(envVar)`

`resolveMode` holds the four rules, in the same order and with the same messages as #5, parameterised by the env var name:

1. Unset in production: "`<ENV>` must be set in production".
2. Unknown value: "`<ENV>` must be one of simulated, sandbox, live".
3. `live` outside production: "`<ENV>`: live mode is not allowed outside production".
4. Unset outside production: `simulated`.

Each category factory then throws "`<ENV>`: no `<mode>` `<label>` provider yet" for a mode it has no provider for. Core banking's messages stay byte-for-byte identical, and its e2e suite proves it.

`timeoutMs('CREDIT_BUREAU_TIMEOUT_MS')`:

- unset gives 5000;
- otherwise the value must match `^[1-9]\d*$`;
- anything else, or a value above 2147483647 (Node fires longer timers after 1 ms), throws "CREDIT_BUREAU_TIMEOUT_MS must be a positive whole number of milliseconds, at most 2147483647".

### Provider arrays, one per category

`credit-bureau.providers.ts`:

```ts
export const creditBureauProviders = [
  {
    provide: CreditBureauClient,
    useFactory: () => {
      const mode = resolveMode('CREDIT_BUREAU_MODE');
      const ms = timeoutMs('CREDIT_BUREAU_TIMEOUT_MS');
      if (mode !== 'simulated')
        throw new Error(`CREDIT_BUREAU_MODE: no ${mode} credit bureau provider yet`);
      return new GuardedCreditBureau(new SimulatedCreditBureau(), ms);
    },
  },
];
```

The module lists `[...coreBankingProviders, ...creditBureauProviders]` in `providers` and both tokens in `exports`. A new category adds its own spread plus its export.

### Conformance suite: a function that returns failures

```ts
runCreditBureauConformance(
  client: CreditBureauClient,
  subjects: { hit: string; thinFile: string; noHit: string },
  expectedMode: ProviderMode,
): Promise<string[]>
```

The checks, each pushing a message on failure:

- `hit` returns a hit that passes `isCreditReport` and has a non-null score;
- `thinFile` returns a hit with a null score;
- `noHit` returns a no-hit and does not throw;
- every report is labelled `expectedMode`;
- every failing `isCreditReport` field is named in its message.

The suite never calls failure personas, because a sandbox or live provider has none. It returns failures instead of being a Jest `describe` factory, so "fails the broken fixture" is just `expect(failures).not.toEqual([])`. A later sandbox provider's test calls it with the vendor's test subjects.

The e2e test runs it against the booted app's `CreditBureauClient`, which proves the wiring too, and against the broken fixture called directly. The fixture returns score 1200, no `providerMode` and amounts as JS numbers.

### ADR-0002 R2 clarification

Append to R2, with "Amended 2026-11-28 (#9)" under Status: _"Provider mode (simulated, sandbox, live) is deployment environment configuration (`LND-IH-008`), not tenant configuration. Per-tenant provider selection and credentials (`LND-IH-002`) are tenant configuration when built."_

### Docs recipe

`docs/integration-hub.md` is under one page:

- the folder layout;
- the steps to add a category: contract with `providerMode`, a persona block, a simulator, a guarded factory in a provider array, one spread line, exports in `index.ts`, a conformance suite and an e2e spec;
- the rule that failures surface as `ProviderUnavailable`.

AGENTS.md "Where to edit" gets a row pointing at it.

## Rejected

- **Identity fields (name, birth date, government ID) in the inquiry now:** there's no applicant entity yet, and only the simulator would read them. The inquiry is an object, so adding them later is additive.
- **Thin file as a third outcome:** real bureaus return a record with an unscorable result. A null score keeps the union at two branches.
- **Worst delinquency as a bucket (`30`/`60`/`90+`):** the rules engine compares numbers, and buckets lose detail a rule may need.
- **One persona file per category folder:** a flow persona (F6) needs behaviour in several adapters under one ref, and the issue names a single `simulated/personas.ts`.
- **Outage that hangs until the timeout:** it would duplicate `SYN-TIMEOUT` and leave the immediate-failure path untested.
- **Each provider validating its own reply:** every new provider would have to remember to. The guard gives all of them the same protection.
- **zod or class-validator for the reply check:** zod is a new dependency. class-validator is built for DTO classes, not plain objects holding `Decimal`. A 25-line guard is enough.
- **One global `PROVIDER_TIMEOUT_MS`:** bureaus, KYC and e-signature have very different latencies.
- **Migrating `CoreUnavailable` to `ProviderUnavailable`:** a drive-by change to a merged capability with its own spec. New categories use `ProviderUnavailable`.
- **Leaving the core-banking mode logic inline and copying it for the bureau:** two copies would drift, and the issue asks that a later category add one line.
- **A Jest `describe` factory for conformance:** asserting that a suite fails is awkward in Jest. A function that returns failures is simple to assert and reusable outside Jest.
- **A startup gate that runs conformance before enabling a provider:** a live provider has no safe test subjects at boot. CI is the gate until a sandbox provider exists.
- **A new ADR for the tenancy clarification:** it narrows R2's wording without changing its intent, so a dated amendment fits.
- **`tenantId` in the inquiry:** nothing is stored or cached yet. Tenant enters with `LND-IH-002`, `LND-IH-004` and `LND-IH-005`.

## Risks / Trade-offs

- [The simulator's reports look nothing like a real bureau's] → They are labelled `simulated` everywhere (`LND-IH-008`). The conformance suite holds every future provider to the same contract.
- [Timeout tests depend on timers and could flake] → The tests use a 200 ms timeout with an upper bound of 1 s, and the outage check only asserts under 200 ms. The timeout persona settles nothing, so there are no stray timers.
- [The contract will grow when identity fields arrive] → It is an additive object field. The simulator and conformance suite live in the same folder.
- [Moving the core-banking factory could change its behaviour] → Its e2e suite runs unchanged and must pass.

## Migration Plan

No database migration. Deploying it adds the optional `CREDIT_BUREAU_MODE` (required in production) and `CREDIT_BUREAU_TIMEOUT_MS`. Production deployments must set `CREDIT_BUREAU_MODE` before they upgrade, or the API won't start. Rollback is reverting the commit.
