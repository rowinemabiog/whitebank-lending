# Design

## Context

`apps/api` has one feature module, `platform`. It has no shared code folder, no `decimal.js` and no integration-hub module. `PlatformModule` already shows how config is read once at bootstrap: a factory provider reads `process.env.TENANT_ID` and throws if it is invalid, which stops startup. `ProblemDetailsFilter` turns any `HttpException` into RFC 9457 and anything else into a 500. Requirements are in `specs/integration-hub-core-banking/spec.md`. The decisions below were settled in the #5 grill.

## Goals / Non-Goals

**Goals:**

- One Decimal, one money wire format, one column transformer, so later issues copy them and invent nothing.
- A core banking client contract that #17 and #23 extend with `getCustomer`, `createLoanAccount` and `disburse` without reshaping it.
- Quote figures someone can check by hand, with the fixtures in the spec.

**Non-Goals:**

- Realistic core banking accounting. The simulator only needs to be deterministic and plausible; the real core is the system of record (ADR-0003 R1).
- The generic adapter framework (timeouts, personas, conformance suite). #9 builds it and may reshape this folder.

## Decisions

### Files

| File                                                                  | Holds                                                                                                                                   |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/common/money.ts`                                        | `Decimal`, `money()`, `formatMoney()`, `IsMoney()`, `numericTransformer`                                                                |
| `apps/api/src/common/money.spec.ts`                                   | Unit tests for the validator and the transformer                                                                                        |
| `apps/api/src/integration-hub/index.ts`                               | The module's public surface: `IntegrationHubModule` and the core banking contract. Other modules import only this file (ADR-0001 R2)    |
| `apps/api/src/integration-hub/integration-hub.module.ts`              | Reads the provider mode; `CoreBankingClient` factory provider; exports `CoreBankingClient`                                              |
| `apps/api/src/integration-hub/core-banking/core-banking.ts`           | `CoreBankingClient` (abstract class, also the DI token), `Quote`, `QuoteLine`, `ProviderMode`, `CoreUnavailable`, `CoreProductNotFound` |
| `apps/api/src/integration-hub/core-banking/simulated-core-banking.ts` | `SimulatedCoreBanking`: synthetic catalogue, add-on and annuity math, EIR                                                               |
| `apps/api/test/integration-hub-core-banking.e2e-spec.ts`              | One test per Scenario                                                                                                                   |

`common/` is not a Nest module. It holds plain functions any module may import (#6 adds it to the lint allowlist).

### One Decimal for the app: `Decimal.clone({ precision: 34, rounding: ROUND_HALF_UP })`

`money.ts` exports it, and every other file imports `Decimal` from `src/common/money`, never from `decimal.js`. Cloning means nothing mutates the library's global config. 34 significant digits (IEEE decimal128) keeps the IRR bisection and the powers exact well beyond centavos.

### Money in TypeScript is `Decimal`; in JSON it is a string with at most 2 decimals

- `money(s)` is `new Decimal(s)`.
- `formatMoney(d)` is `d.toFixed(2)`, which rounds half up.
- `IsMoney()` is class-validator `Matches(/^\d{1,16}(\.\d{1,2})?$/)` with a money message. `matches` only accepts strings, so a JSON number fails. Negatives, exponents, more than 2 decimals, more than 16 integer digits (what `numeric(18,2)` holds) and empty strings fail the pattern.
- DTO fields stay `string`; services call `money()`. Quote results hold `Decimal`, so the caller formats at its JSON edge.

### Column convention: `numeric(18,2)` for amounts, `numeric(9,6)` for rates, with `numericTransformer`

`to`: `Decimal` → `d.toFixed()`. With no argument there is no exponent notation, which `toString()` would produce for large or small values. `from`: string → `Decimal`. `null` and `undefined` pass through both ways. Nothing uses it in this change. The first money column does, and it has unit tests now.

### Contract: abstract class `CoreBankingClient` as the DI token

```ts
abstract class CoreBankingClient {
  abstract quote(
    coreProductCode: string,
    principal: Decimal,
    tenorMonths: number,
    annualRate: Decimal,
  ): Promise<Quote>;
}
interface Quote {
  providerMode: ProviderMode;
  installment: Decimal;
  totalInterest: Decimal;
  totalRepayable: Decimal;
  eir: Decimal;
  schedule: QuoteLine[];
}
interface QuoteLine {
  period: number;
  installment: Decimal;
  principal: Decimal;
  interest: Decimal;
  balance: Decimal;
}
```

- It is async because a real core is a network call.
- `annualRate` and `eir` are nominal percent a year (`14.40` means 14.40%).
- `tenorMonths` is a count, not money, so it stays a `number`.
- Consumers inject `CoreBankingClient`. Only the module's factory knows which implementation it gets.

### Provider mode: `CORE_BANKING_MODE`, read once in the factory

The rules are checked in this order, each throwing a plain `Error` that stops bootstrap:

1. Unset: `simulated`, unless `NODE_ENV === 'production'`, which throws "CORE_BANKING_MODE must be set in production".
2. Not one of `simulated|sandbox|live`: throws "CORE_BANKING_MODE must be one of simulated, sandbox, live".
3. `live` and not production: throws "live mode is not allowed outside production".
4. `sandbox` or `live`: throws "no <mode> core banking provider yet".

`simulated` returns `new SimulatedCoreBanking()`, which labels every quote `providerMode: 'simulated'`. Case 4 goes away when a sandbox or live client is added.

### Simulated catalogue

| Code          | Behavior                           |
| ------------- | ---------------------------------- |
| `SIM-PL`      | add-on                             |
| `SIM-HL`      | diminishing-balance annuity        |
| `SIM-OUTAGE`  | throws `CoreUnavailable`           |
| anything else | throws `CoreProductNotFound(code)` |

### Quote math (P = principal, n = tenor, r = annualRate / 100 / 12)

**Add-on** (prototype `monthly()` for personal loans):

- Monthly interest `I = round2(P × r)`.
- Regular principal `p = P / n` rounded **down** to centavos, so the last line absorbs a small positive remainder and no balance goes negative.
- Installment `= p + I`.
- Every line has interest `I` and principal `p`, except that the last line's principal is the remaining balance.

**Annuity** (prototype `monthly()` for home loans):

- Installment `= round2(P × r / (1 − (1 + r)^−n))`, or `round2(P / n)` when `r = 0`.
- Each line's interest is `round2(balance × r)` and its principal is installment − interest.
- The last line's principal is the remaining balance, and its installment is principal + interest.

**Both methods:**

- `round2` is half-up to centavos (except the add-on regular principal above).
- Total interest = Σ line interest; total repayable = P + total interest.
- Line `balance` is what remains after that line, so the last line is `0.00`.

**EIR** (prototype `eir()`, but over the actual cash flows):

- Find the monthly rate `m` where −P + Σ installmentₖ / (1 + m)ᵏ = 0, by bisection on [0, 1] in Decimal until the interval is below 1e-15. The NPV keeps a running discount factor instead of a power per line.
- If the NPV is still positive at m = 1 (above about 1200% a year), `quote()` throws a plain `Error` instead of returning a wrong figure.
- EIR = round2(((1 + m)¹² − 1) × 100). A 0% loan gives 0.00.
- Fees are not part of it yet (see proposal, Out of scope).

### Input assertions

Callers' DTOs validate user input. `quote()` only asserts that principal > 0, tenor is an integer from 1 to 360, and rate ≥ 0. A failure throws a plain `Error`, which means a bug in the caller and becomes a 500.

### Errors

- `CoreUnavailable extends ServiceUnavailableException('Core banking is unavailable')`.
- `CoreProductNotFound extends UnprocessableEntityException('Core product <code> not found')`.

If either reaches an HTTP response, the existing filter renders a 503 or 422 problem details, with no filter change (ADR-0004 R2). Callers that want a fallback catch them with `instanceof`. Errors carry no provider mode; only results do.

### Test convention for capabilities with no HTTP endpoint

Scenarios are tested in `apps/api/test/<capability>.e2e-spec.ts` against the booted `AppModule` (`Test.createTestingModule({ imports: [AppModule] }).compile()`):

- Exported services through `app.get(Token)`.
- Events through the event bus, once #6 lands.
- Startup refusals by asserting that `compile()` rejects with the expected message.

Each test sets `process.env.CORE_BANKING_MODE` and `NODE_ENV` and restores them in `afterEach`. The rule goes into `openspec/config.yaml` under `rules.tasks`, so later proposals inherit it.

## Rejected

- **One amortisation method only (annuity or add-on):** the prototype uses both, and the method is a core product attribute (PRD 6.1, P2). A single method would let the contract quietly assume it.
- **Rate as a fraction (`0.144`):** banks and the prototype speak in percent, and percent removes a ×100 at every display.
- **Due dates on schedule lines:** they need a first-due date and business-day rules, and the core assigns them at booking.
- **Nominal EIR (m × 12):** the prototype annualises as (1 + m)¹² − 1. The exact BSP Circular 730 formula is for counsel to confirm when disclosure (`LND-CMP-002`) lands. This is the simulator, not the real core.
- **Actuarial add-on split (interest = balance × monthly IRR):** it is closer to how banks account for add-on loans, but it changes only the per-line principal/interest labels and the balance column. Installment, totals and EIR are identical, and it can't be checked by hand. The prototype never shows lines. It is the upgrade path if a demo needs realistic early-payoff balances (`ponytail:` note in the simulator).
- **An env or runtime toggle for outages:** not deterministic per call. The reserved product code `SIM-OUTAGE` works in tests, demos and any flow.
- **`CoreUnavailable` as a plain `Error`:** it would surface as a 500 with no detail. A 503 says what happened.
- **Quote results as strings:** ADR-0003 R2 makes money `Decimal` in TypeScript. Strings would force every consumer to re-parse before doing arithmetic.
- **`@Transform` to `Decimal` in DTOs:** class-validator would then see a `Decimal`, not the raw JSON, and couldn't reject numbers. A string DTO plus `money()` is one line.
- **Setting the global `Decimal.set(...)`:** any import of `decimal.js` elsewhere could change rounding app-wide.
- **A calculator HTTP endpoint now:** no consumer yet, and its shape (borrower or staff, auth) belongs to the intake or offer issue.
- **Unit tests on the service instead of booted-app e2e for Scenarios:** `openspec/config.yaml` says Scenarios describe observable behavior. Booting `AppModule` proves the wiring and the startup rules too.

## Risks / Trade-offs

- [The simulator's figures differ from the real core's] → It is labelled `simulated` everywhere (`LND-IH-008`). The sandbox and live clients arrive with the real core API, and #9's conformance suite will hold every provider to the same contract.
- [`SIM-*` codes leak into product configuration] → They are synthetic by name, and live mode can't start outside production, so a live core never sees them.
- [Bisection runs about 50 rounds of up to 360 Decimal divisions each, synchronously] → It measures about 30 ms for a 360-month quote (it was about 600 ms with a power per line). Revisit, for example with Newton's method, if quotes are ever batched.

## Migration Plan

No database migration. Deploying it adds the optional env var `CORE_BANKING_MODE` (required in production). Rollback is reverting the commit.
