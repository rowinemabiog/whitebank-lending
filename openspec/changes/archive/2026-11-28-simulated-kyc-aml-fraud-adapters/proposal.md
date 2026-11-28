# Proposal

## Why

F1 step 02 runs KYC, AML and fraud checks before the bureau pull, and F6 step 01 auto-declines on an AML sanctions match. Today integration-hub has only a credit bureau. This change, issue #12, adds the three screening categories on the adapter pattern from #9, so the decision pipeline (#18) and the AML escalation (#25) have something to call. It delivers `LND-IH-001`, the timeout part of `LND-IH-003`, `LND-IH-007`, `LND-IH-008` and `LND-IH-009` for KYC, AML and fraud, and the onboarding-screening part of `LND-CMP-005`.

## What Changes

- **Three contracts**, each an abstract client class taking `{ subjectRef }`, and each result carries `providerMode`:
  - `KycClient.verify()` returns `pass` or `fail`, a separate liveness `pass`/`fail`, and reasons (none on a pass, at least one on a fail);
  - `AmlClient.screen()` returns `clear`, or `match` with one or more `{ listName, summary }` matches;
  - `FraudClient.assess()` returns a risk level `low`, `medium` or `high` and signals `{ code, description }`, at least one for medium or high.
- **Personas.** `simulated/personas.ts` gains `kyc`, `aml` and `fraud` blocks:
  - `SYN-F1-PRIME` passes, is clear and is low risk, each with a short delay;
  - `SYN-F6-SANCTIONS` matches `OFAC SDN (simulated)` with summary `94% name match (synthetic)`;
  - new `SYN-FRAUD-HIGH` is high risk with velocity and duplicate-identity signals;
  - new `SYN-KYC-FAIL` fails KYC with liveness failed;
  - `SYN-OUTAGE`, `SYN-TIMEOUT` and `SYN-MALFORMED` fail the same way in all three categories.

  Any other ref gets the neutral answer: KYC pass, AML clear, fraud low with no signals.

- **Simulators, guards and provider arrays** per category, as `docs/integration-hub.md` prescribes, with env vars `KYC_MODE`, `AML_MODE`, `FRAUD_MODE` and `KYC_TIMEOUT_MS`, `AML_TIMEOUT_MS`, `FRAUD_TIMEOUT_MS` (default 5000). Failures become `ProviderUnavailable('kyc' | 'aml' | 'fraud', reason)`.
- **Three conformance suites**: `runKycConformance`, `runAmlConformance` and `runFraudConformance`. Each takes a client, the subjects it answers for each case and the expected mode, and returns failures.
- **Docs.** `docs/integration-hub.md` lists the new categories; `apps/api/.env.example` gets the six variables.

## Capabilities

### New Capabilities

- `integration-hub-screening-checks`: identity verification (eKYC with liveness), AML and sanctions screening, and fraud risk assessment for the rest of lending. Covers the simulated providers and their personas, provider-unavailable handling, provider-mode rules and a conformance suite for each category.

### Modified Capabilities

None. `integration-hub-credit-bureau` and `integration-hub-core-banking` keep their requirements.

## Impact

- **Nest modules:** only `integration-hub`. It gains `kyc/`, `aml/` and `fraud/` folders, one provider spread and one export per category in `integration-hub.module.ts`, and new public names in `index.ts` (ADR-0001 R2). #14 and #26 touch the same module, index and persona files in parallel; each adds its own lines.
- **API contract:** no route changes; `openapi.json` is unchanged.
- **Database:** none. Nothing is stored, so ADR-0002 R1 does not apply and no tenant-isolation Scenario is needed.
- **Config:** six new env vars. The mode vars are required in production.
- **Dependencies:** none.

## Out of scope

- Real OFAC SDN or UN list screening with fuzzy name matching (PRD 9.5), PEP and adverse-media detail, match scores.
- AML escalation to compliance and the export to the bank's AML system (#25); screening before disbursement (#23); suspicious-activity reports.
- Acting on the results: knockouts, referral triggers and fallback on `ProviderUnavailable` belong to decisioning (#18).
- Income verification (#26), device intelligence, identity fields in the inquiry.
- Sandbox and live providers; retries, circuit breakers, call log, caching, costs (as in #9).
