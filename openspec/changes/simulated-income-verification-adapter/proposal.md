## Why

F1 step 02 runs KYC, AML, fraud, bureau and income checks. The bureau adapter (#9) set the integration-hub pattern, but lending has no way yet to learn an applicant's verified income, and #18's "declared vs verified income mismatch" referral trigger needs it. This change, issue #26, adds the income and employment verification category (PRD 9.2) on the #9 pattern. It delivers `LND-IH-001`, the timeout part of `LND-IH-003`, `LND-IH-007`, `LND-IH-008` and `LND-IH-009` for income verification, and supplies the verified figure that `LND-DEC-006` compares (the trigger itself is #18).

## What Changes

- **Income-verification contract.** One operation, `verify({ applicantRef, declaredMonthlyIncome })`, with the declared figure as a `Decimal`. It returns one of two outcomes, and both carry the provider mode:
  - `unverified` (no record found);
  - `verified`, with the verified monthly income (`Decimal`, exact to the centavo), the source (`payroll`, `employer` or `government-record`), the employer name and the months of income history.
- **Personas** in the shared `simulated/personas.ts` get an optional income block:
  - `SYN-F1-PRIME`: verified, equal to the declared figure, from payroll;
  - `SYN-INCOME-MISMATCH` (new): verified at 75% of the declared figure, from the employer, so it is always more than 15% below;
  - `SYN-NO-INCOME-RECORD` (new): no income block, so unverified like any unknown reference;
  - `SYN-OUTAGE`, `SYN-TIMEOUT`, `SYN-MALFORMED`: fail the income check the same way they fail the bureau.
- **Simulated income-verification provider** driven by those blocks, wrapped in a guard (timeout `INCOME_VERIFICATION_TIMEOUT_MS`, default 5000, plus the contract check) that turns every failure into `ProviderUnavailable('income-verification', reason)`.
- **Provider mode** `INCOME_VERIFICATION_MODE`, through the shared `resolveMode` with the same rules as the bureau.
- **Conformance suite** `runIncomeVerificationConformance(client, { verified, unverified }, expectedMode)`, exported for later sandbox and live providers; the simulator passes it, a broken fixture fails it.
- **Docs.** `docs/integration-hub.md` lists the new category; `apps/api/.env.example` gets the two variables.

## Capabilities

### New Capabilities

- `integration-hub-income-verification`: verified monthly income and employment for an applicant (verified or unverified), the simulated provider and its personas, provider-unavailable handling, the provider-mode rules for the income adapter, and its conformance suite.

### Modified Capabilities

None. The bureau personas keep their bureau behaviour; they only gain an income block.

## Impact

- **Nest modules:** only `integration-hub`. A new `income-verification/` folder, one spread and one export in `integration-hub.module.ts`, new names in `index.ts`, income blocks in `simulated/personas.ts`.
- **API contract:** no route changes; `openapi.json` is unchanged.
- **Database:** no table or migration. Nothing is stored, so ADR-0002 R1 does not apply and no tenant-isolation Scenario is needed.
- **Config:** `INCOME_VERIFICATION_MODE` and `INCOME_VERIFICATION_TIMEOUT_MS`.
- **Dependencies:** none.

## Out of scope

- The mismatch referral trigger (`LND-DEC-006`, #18) and any comparison of declared vs verified in this adapter.
- Verified income from core banking salary credits for existing customers; Wave 1 uses this adapter only.
- OCR of payslips (F3), bank statement analysis (`LND-DOC-007`, F2), staff confirmation of verified income (F3).
- A bureau file for `SYN-INCOME-MISMATCH`; #18 adds it if its tests need one.
- Retries, circuit breakers, call log, caching, cost tracking, per-tenant providers (`LND-IH-002`–`006`), and sandbox or live providers.
