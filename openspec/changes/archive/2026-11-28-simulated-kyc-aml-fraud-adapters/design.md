# Design

## Context

#9 built the adapter pattern on the credit bureau (`apps/api/src/integration-hub/credit-bureau/`) and wrote the recipe in `docs/integration-hub.md`. Every category gets these files:

- a contract (abstract class as DI token, result types, `reportProblems`);
- a simulator driven by a block in `simulated/personas.ts`;
- a guard (`withTimeout` plus the contract check);
- a provider array using `resolveMode`/`timeoutMs`;
- a conformance function that returns failures;
- an e2e spec against the booted `AppModule`.

This change applies that recipe three times. Requirements are in `specs/integration-hub-screening-checks/spec.md`. Every decision below was settled in the #12 grill.

## Goals / Non-Goals

**Goals:**

- Three categories that #18 (decision pipeline) and #25 (AML escalation) can inject without knowing the provider.
- No change to the shared plumbing (`provider-mode.ts`, `provider-unavailable.ts`) or to the credit-bureau and core-banking capabilities.

**Non-Goals:**

- Acting on the results (knockouts, referrals, fallback): that is #18.
- Real list screening, PEP and adverse media, match scores, device intelligence (proposal, Out of scope).

## Decisions

### Files

Under `apps/api/src/integration-hub/`, each of `kyc/`, `aml/` and `fraud/` holds `<c>.ts`, `simulated-<c>.ts`, `guarded-<c>.ts`, `<c>.providers.ts` and `<c>.conformance.ts`. Also:

| File                        | Change                                                                                  |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `simulated/personas.ts`     | `Behaviour<R>` type; `kyc`, `aml`, `fraud` blocks on `Persona`; two new personas        |
| `simulated/simulate.ts`     | `simulate(behaviour, category, malformed)`: the delay and failure modes the three share |
| `integration-hub.module.ts` | one spread in `providers` and one entry in `exports` per category                       |
| `index.ts`                  | the clients, result types and conformance functions                                     |

Tests: `apps/api/test/integration-hub-screening-checks.e2e-spec.ts` and `apps/api/test/fixtures/broken-screening.ts`. That fixture holds one broken provider per category.

### Contracts: `{ subjectRef }` in, a labelled result out

```ts
abstract class KycClient {
  abstract verify(inquiry: KycInquiry): Promise<KycResult>;
}
type KycResult = {
  outcome: 'pass' | 'fail';
  liveness: 'pass' | 'fail';
  reasons: string[];
  providerMode: ProviderMode;
};

abstract class AmlClient {
  abstract screen(inquiry: AmlInquiry): Promise<AmlResult>;
}
type AmlResult =
  | { outcome: 'clear'; providerMode: ProviderMode }
  | { outcome: 'match'; providerMode: ProviderMode; matches: AmlMatch[] };
interface AmlMatch {
  listName: string;
  summary: string;
}

abstract class FraudClient {
  abstract assess(inquiry: FraudInquiry): Promise<FraudAssessment>;
}
type FraudAssessment = {
  riskLevel: 'low' | 'medium' | 'high';
  signals: FraudSignal[];
  providerMode: ProviderMode;
};
interface FraudSignal {
  code: string;
  description: string;
}
```

`KycInquiry`, `AmlInquiry` and `FraudInquiry` are each `{ subjectRef: string }`. They are separate types because their identity fields will differ when intake brings them. Categories in `ProviderUnavailable` are `'kyc'`, `'aml'` and `'fraud'`. AML runs at onboarding and before disbursement (#23) through the same `screen()` call, with no `stage` field.

### `reportProblems` per category

Each contract file exports `reportProblems(value): string[]` and an `is<Result>` guard, as `credit-bureau.ts` does. All three check that `providerMode` is one of the three modes. Then:

- **KYC:**
  - `outcome` and `liveness` are each `pass`/`fail`;
  - `reasons` is an array of non-empty strings;
  - a pass has liveness `pass` and no reasons;
  - a fail has at least one reason.
- **AML:**
  - `outcome` is `clear` or `match`;
  - a match has a non-empty `matches` array;
  - each entry has a non-empty string `listName` and `summary`.
- **Fraud:**
  - `riskLevel` is `low`/`medium`/`high`;
  - `signals` is an array of entries with a non-empty string `code` and `description`;
  - medium and high have at least one signal.

### Personas

`simulated/personas.ts` gains a generic behaviour type, and `BureauBehaviour` stays as it is:

```ts
interface Behaviour<R> {
  delayMs?: number;
  fail?: 'outage' | 'timeout' | 'malformed';
  result?: R;
}
interface Persona {
  label: string;
  bureau?: BureauBehaviour;
  kyc?: Behaviour<{ outcome; liveness; reasons }>;
  aml?: Behaviour<{ outcome: 'clear' } | { outcome: 'match'; matches: { listName; summary }[] }>;
  fraud?: Behaviour<{ riskLevel; signals: { code; description }[] }>;
}
```

| Ref                | kyc                                                     | aml                                                         | fraud                                                                                                                                                             |
| ------------------ | ------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SYN-F1-PRIME`     | `delayMs: 100`, pass, liveness pass, no reasons         | `delayMs: 50`, clear                                        | `delayMs: 50`, low, no signals                                                                                                                                    |
| `SYN-F6-SANCTIONS` | —                                                       | match: `OFAC SDN (simulated)`, `94% name match (synthetic)` | —                                                                                                                                                                 |
| `SYN-FRAUD-HIGH`   | —                                                       | —                                                           | high; `velocity` "4 applications with this mobile number in 24 hours (synthetic)", `duplicate-identity` "ID number already used by another applicant (synthetic)" |
| `SYN-KYC-FAIL`     | fail, liveness fail, `face-mismatch`, `liveness-failed` | —                                                           | —                                                                                                                                                                 |
| `SYN-OUTAGE`       | `fail: 'outage'`                                        | `fail: 'outage'`                                            | `fail: 'outage'`                                                                                                                                                  |
| `SYN-TIMEOUT`      | `fail: 'timeout'`                                       | `fail: 'timeout'`                                           | `fail: 'timeout'`                                                                                                                                                 |
| `SYN-MALFORMED`    | `fail: 'malformed'`                                     | `fail: 'malformed'`                                         | `fail: 'malformed'`                                                                                                                                               |

A dash, or an unknown ref, gets the neutral answer: KYC pass with liveness pass and no reasons, AML clear, fraud low with no signals. All labels are invented (PRD 9.5).

### Simulators share `simulate()`

```ts
async function simulate<R>(
  b: Behaviour<R> | undefined,
  category: string,
  malformed: unknown,
): Promise<R | undefined>;
```

It waits `delayMs`, then:

- `outage` throws `ProviderUnavailable(category, 'outage')`;
- `timeout` returns a promise that never settles;
- `malformed` returns `malformed`, cast;
- otherwise it returns `b?.result`.

Each persona `result` is the category's result without `providerMode`. Each simulator maps `undefined` to its neutral answer and spreads in `providerMode: 'simulated'`, malformed payloads included. Malformed payloads:

- KYC `{ outcome: 'passed' }`;
- AML `{ outcome: 'match', matches: [] }`;
- fraud `{ riskLevel: 'severe', signals: 'velocity' }`.

`SimulatedCreditBureau` keeps its own switch (no drive-by refactor).

### Guards and provider arrays

`GuardedKyc`, `GuardedAml` and `GuardedFraud` copy `GuardedCreditBureau`: `withTimeout(() => inner.<method>(q), ms, '<category>')`, then throw `ProviderUnavailable(category, 'malformed')` if `is<Result>` fails. Each provider array copies `creditBureauProviders` with these values:

| Category | Mode var     | Timeout var        | No-provider message                        |
| -------- | ------------ | ------------------ | ------------------------------------------ |
| KYC      | `KYC_MODE`   | `KYC_TIMEOUT_MS`   | `KYC_MODE: no <mode> KYC provider yet`     |
| AML      | `AML_MODE`   | `AML_TIMEOUT_MS`   | `AML_MODE: no <mode> AML provider yet`     |
| Fraud    | `FRAUD_MODE` | `FRAUD_TIMEOUT_MS` | `FRAUD_MODE: no <mode> fraud provider yet` |

The module adds `...kycProviders, ...amlProviders, ...fraudProviders` after the bureau spread. Order matters for the existing "Production requires a bureau provider mode" test: the bureau factory must throw before the screening factories do when all of them are unset.

### Conformance suites

```ts
runKycConformance(client, { pass, fail }, expectedMode): Promise<string[]>
runAmlConformance(client, { clear, match }, expectedMode): Promise<string[]>
runFraudConformance(client, { low, high }, expectedMode): Promise<string[]>
```

Each copies `runCreditBureauConformance`. It calls each subject, catches a throw as a failure, prefixes each `reportProblems` message with the subject name, checks the mode label, and checks the expected answer:

- `pass` passes and `fail` fails;
- `clear` is clear and `match` is a match;
- `low` is low and `high` is high.

The suites never use failure personas. Subject types are exported as `KycSubjects`, `AmlSubjects` and `FraudSubjects`.

### Scenario tests loop over categories

Shared Scenarios (outage, malformed, timeout, the startup refusals) are one test each. Each test loops over a table `[{ category, call, modeVar, timeoutVar }]`. Startup refusals boot once per category, setting only that category's variable. "Production requires each screening provider mode" sets `CORE_BANKING_MODE`, `CREDIT_BUREAU_MODE` and the other two screening modes, and leaves one unset.

## Rejected

- **A `stage` field (onboarding / pre-disbursement) on the AML inquiry:** the screening call is the same; #23 calls it again.
- **A single AML match instead of a list:** screening tools return several hits, and #25 records each list and summary.
- **A match score on AML entries:** fuzzy matching is out of scope; the summary carries the text.
- **Fraud signals as bare code strings:** the staff case view needs a description; rules key on the code.
- **A numeric fraud score:** nothing consumes it; #18 decides the fraud flag from the level.
- **Unknown ref → KYC fail or AML/fraud error:** with neutral answers, any `SYN-…` ref works as a clean applicant in #18 and in demos, without persona blocks.
- **A medium-fraud persona:** the contract supports medium, but no Scenario or downstream issue needs one yet.
- **Separate Scenarios per category for every shared rule (about 36):** the rules are identical, so one Scenario looping over the categories proves each one with a third of the text.
- **A generic `Adapter<TReq, TRes>` or generic guard:** rejected in #9; each category's contract is its own class, and a guard is 15 lines.
- **Moving `SimulatedCreditBureau` onto `simulate()`:** a drive-by change to a merged capability.
- **One `SCREENING_MODE` for all three:** each category gets its own provider and latency, so each has its own mode and timeout.

## Risks / Trade-offs

- [Simulated screening looks nothing like a real watchlist hit] → Every result is labelled `simulated`, and the list name itself says `(simulated)`.
- [#14 and #26 edit `integration-hub.module.ts`, `index.ts` and `personas.ts` in parallel] → Each adds separate lines, and the rebase keeps both sides (ship-issue pre-merge sync).
- [Looping tests hide which category failed] → Each assertion includes the category name in its expected value.
- [Three more timeout tests slow the suite] → 3 × 200 ms, run sequentially.

## Migration Plan

No database migration. Production must set `KYC_MODE`, `AML_MODE` and `FRAUD_MODE` before it upgrades, or the API will not start. The timeout vars are optional. Rollback is reverting the commit.
