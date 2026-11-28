# Proposal

## Why

F1 step 02 runs a bureau pull, and every later adapter (KYC, AML, fraud, e-signature, income) needs the same building blocks. Each needs a category contract, a persona-driven simulator, a timeout that turns a provider failure into one typed error, a provider-mode switch and a conformance suite. Core banking (#5) built only the first simulator and mode rule. This change, issue #9 (foundation 5 of 5), builds the full pattern on the credit-bureau category so every later adapter copies it. It delivers `LND-IH-001`, the timeout part of `LND-IH-003`, `LND-IH-007`, `LND-IH-008` and `LND-IH-009` for credit bureaus.

## What Changes

- **Credit-bureau contract.** One operation, `pull({ subjectRef })`, keyed by a synthetic applicant reference (`SYN-…`). It returns one of two outcomes, and both carry the provider mode:
  - `no-hit`;
  - `hit`, with a bureau score (integer 300–850, or none for a thin file), the active loans (product type, outstanding balance, monthly installment, both `Decimal`) and the worst delinquency in days over the last 24 months.
- **Shared synthetic personas** in `integration-hub/simulated/personas.ts`. Each persona has a ref, a label and one optional block per category. This change fills only the bureau block, for six personas:
  - `SYN-F1-PRIME` (prime hit, with a short delay);
  - `SYN-F6-SANCTIONS` (an ordinary hit; its sanctions hit belongs to the future AML adapter);
  - `SYN-THIN-FILE`;
  - `SYN-OUTAGE`;
  - `SYN-TIMEOUT` (never replies);
  - `SYN-MALFORMED`.

  Any other ref gives a no-hit.

- **Simulated credit-bureau provider**, driven by those personas. It can delay a reply, fail it as an outage, never answer, or return a malformed reply.
- **Provider guard.** The module wraps the selected provider in one guard. The guard applies a timeout (`CREDIT_BUREAU_TIMEOUT_MS`, default 5000) and checks each reply against the contract. A timeout, a provider failure or a malformed reply becomes a typed `ProviderUnavailable` with a category and a reason (`timeout`, `outage` or `malformed`). It is a 503 if it ever reaches HTTP, and it never crashes the caller.
- **Shared provider-mode resolution.** The core-banking mode rules move out of the module into one helper, used by both `CORE_BANKING_MODE` and the new `CREDIT_BUREAU_MODE`. Core banking behaves exactly as before, with the same messages. Each category exports a provider array from its own folder, so a new category adds one line to `integration-hub.module.ts`.
- **Conformance suite.** `runCreditBureauConformance(client, subjects)` returns the list of failed checks: contract shape, mode label, score range, 2-decimal amounts, and no-hit (not an error) for an unknown subject. The simulator passes it; a deliberately broken provider fixture fails it. It is exported for later sandbox and live providers.
- **Docs.** A new `docs/integration-hub.md` with a short recipe for adding an adapter. ADR-0002 R2 gets a dated clarification: provider mode is deployment configuration, and per-tenant provider selection (`LND-IH-002`) is deferred tenant configuration. `apps/api/.env.example` gets the two new variables.

## Capabilities

### New Capabilities

- `integration-hub-credit-bureau`: credit reports from a bureau for the rest of lending (hit or no-hit), the simulated bureau provider and its personas, provider-unavailable handling (timeout, outage, malformed reply), the provider-mode rules for the bureau adapter, and the bureau conformance suite.

### Modified Capabilities

None. `integration-hub-core-banking` keeps its requirements; only its wiring moves into the shared helper.

## Impact

- **Nest modules:** only `integration-hub` changes. It gains a `credit-bureau/` folder, a shared `simulated/` folder, a provider-mode helper and the provider guard, and exports `CreditBureauClient`, `ProviderUnavailable`, the report types and `runCreditBureauConformance` from `index.ts` (ADR-0001 R2). `app.module.ts` is unchanged.
- **API contract:** no route changes; `openapi.json` is unchanged.
- **Database:** no table or migration. Nothing is stored, so ADR-0002 R1 does not apply and no tenant-isolation Scenario is needed.
- **Config:** new env vars `CREDIT_BUREAU_MODE` (same rules as `CORE_BANKING_MODE`) and `CREDIT_BUREAU_TIMEOUT_MS` (optional, a positive integer).
- **Dependencies:** none. The reply check is a small hand-written type guard.
- **ADR:** ADR-0002 R2 gets a clarification only, with no change to its intent.

## Out of scope

- Retries, backoff and circuit breakers (the rest of `LND-IH-003`), and the refer-to-human fallback itself. Decisioning catches `ProviderUnavailable` when it is built.
- The call log (`LND-IH-004`), caching (`LND-IH-005`), cost tracking (`LND-IH-006`), and per-tenant provider selection and credentials (`LND-IH-002`).
- Identity fields (name, birth date, government ID) in the bureau inquiry. They arrive with intake or the first sandbox provider.
- A startup gate that runs the conformance suite before a provider is enabled. Today the gate is the test suite in CI.
- Sandbox and live bureau providers; CIC submission (`LND-CMP-003`).
- Changing `CoreUnavailable` to extend `ProviderUnavailable`.
