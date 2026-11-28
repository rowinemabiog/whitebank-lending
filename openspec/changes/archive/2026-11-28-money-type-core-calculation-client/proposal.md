# Proposal

## Why

Every Wave 1 issue that touches an amount or calls core banking needs one shared way to do it. That means offers, disclosure, booking (#17, #23) and decisioning. Without one, each would invent its own money handling and its own core stub. ADR-0003 already decides the rules: Decimal money, and quotes come from core. This change, issue #5 (foundation 1 of 5), puts those rules into code. It delivers the core-calculation half of `LND-INT-004` and the first simulated provider and provider-mode rule of `LND-IH-007` and `LND-IH-008`.

## What Changes

- **Money type** (`apps/api/src/common/money.ts`, ADR-0003 R2):
  - The app's single `Decimal` (34 significant digits, ROUND_HALF_UP).
  - `money()` parses a decimal string; `formatMoney()` formats to exactly 2 decimals.
  - `@IsMoney()` accepts a JSON string `^\d+(\.\d{1,2})?$` and rejects JSON numbers.
  - A `numeric` column transformer (Decimal ⇄ string).
  - It has unit tests. No endpoint or table uses it yet; the first consumers are #17 and #23 onward.
- **Core banking client** in a new `integration-hub` Nest module. It exports one operation:
  - `quote(coreProductCode, principal, tenorMonths, annualRate)`.
  - It returns the regular installment, total interest, total repayable, EIR (percent a year) and a schedule of numbered lines (installment, principal, interest, balance). It also returns `providerMode`.
- **Simulated core provider.** It holds a synthetic product catalogue:
  - `SIM-PL` is add-on interest, the personal loan method in the prototype.
  - `SIM-HL` is a diminishing-balance annuity, the home loan method in the prototype.
  - `SIM-OUTAGE` always fails as unavailable.
  - Results are deterministic, computed in Decimal and rounded to centavos.
  - An unknown code fails with a typed product-not-found error. An outage fails with a typed `CoreUnavailable` error (503 if it reaches HTTP).
- **Provider mode** comes from the new env var `CORE_BANKING_MODE` (`simulated|sandbox|live`):
  - Unset means `simulated`, except in production, where it must be set.
  - The API refuses to start in `live` mode outside `NODE_ENV=production`, and on an unknown value.
  - It also refuses `sandbox` and `live` for now, because neither provider exists yet.
- **Test convention** for capabilities with no HTTP endpoint goes into `openspec/config.yaml`. Scenarios are tested against the booted `AppModule`, through exported services, the event bus and startup failures. #6, #9, #12–#14, #18 and #26 follow it.
- `CORE_BANKING_MODE` is added to `apps/api/.env.example`.

## Capabilities

### New Capabilities

- `integration-hub-core-banking`: loan quotes calculated by core banking, the simulated core provider, and the provider-mode rules for the core adapter.

### Modified Capabilities

None.

## Impact

- **Nest modules:**
  - A new `integration-hub` module (`apps/api/src/integration-hub/`, PRD 9.1 per ADR-0001) owns and exports the core banking client. Other modules use only that export (ADR-0001 R2), and #17 and #23 add operations to it.
  - A new shared `apps/api/src/common/` holds `money.ts`. It is not a module: it is plain functions every module may import.
  - `app.module.ts` imports `IntegrationHubModule`.
- **API contract:** no route changes. `openapi.json` is unchanged.
- **Database:** no table or migration. The column transformer is ready for the first money column.
- **Config:** new env var `CORE_BANKING_MODE`. It is optional outside production and required in production.
- **Dependencies:** adds `decimal.js`, which ADR-0003 R2 already names. No installed package does arbitrary-precision decimal arithmetic, and `pg` returns `numeric` as a string with no arithmetic.
- **Tenancy:** quotes read no tenant data, so no tenant-isolation Scenario applies. Per-tenant provider selection is `LND-IH-002`, deferred.

## Out of scope

- Any calculator or quote HTTP endpoint. The visible half of `LND-INT-004` arrives with the intake or offer issue that uses it.
- Customer lookup (#17); account creation and disbursement (#23); the sandbox and live clients; per-tenant provider settings (`LND-IH-002`).
- Fees in the quote or EIR. Fees live in the core product catalogue and arrive with disclosure (`LND-CMP-002`).
- Due dates on schedule lines. The core assigns them at booking.
- Simulated delays, timeouts, malformed replies, personas and the conformance suite. Those are #9's adapter pattern.
- Negative money amounts.
