## Why

F2 (Joel, the referred thin-file applicant) needs bank statement analysis at step 05: once the borrower uploads 3 months of statements, the system confirms salary and obligations before the officer recommends a counter-offer. Lending has no such adapter yet, and no test borrower that reaches F2 step 01 (a thin bureau file in the referral band). This change, issue #55, adds the statement-analysis category on the integration-hub pattern (`docs/integration-hub.md`) and the `SYN-F2-THIN` persona. It delivers the provider side of `LND-DOC-007` and `LND-IH-001`, the timeout part of `LND-IH-003`, and `LND-IH-007`, `LND-IH-008` and `LND-IH-009` for statement analysis. #57 calls the adapter when the borrower uploads.

## What Changes

- **Statement-analysis contract.** One operation, `analyse({ applicantRef, statements })`, where each statement is the uploaded file (`fileName`, `contentType`, `content`). It returns one of two outcomes, and both carry the provider mode:
  - `no-analysis` (the provider could not analyse the statements);
  - `analysed`, with the average monthly salary credit (`Decimal`), months covered, months with a salary credit, recurring obligations (description and monthly amount), average daily balance (`Decimal`, may be negative) and returned items.
- **Personas** in `simulated/personas.ts` get an optional `statements` block:
  - `SYN-F2-THIN` (new): salary 54,800.00 in 3 of 3 months, one 6,000.00 credit card obligation, ADB 18,450.00, no returned items. It also gets a thin bureau file (no score, one credit card at 6,000.00 a month) and verified income (payroll, `Brightline BPO Services`, 36 months), so a full application scores 610 (grade C) and is referred for a thin file;
  - `SYN-OUTAGE`, `SYN-TIMEOUT`, `SYN-MALFORMED`: fail statement analysis the way they fail every other category.
- **Simulated provider** driven by those blocks, behind a guard (timeout `STATEMENT_ANALYSIS_TIMEOUT_MS`, default 5000, plus the contract check) that turns every failure into `ProviderUnavailable('statement-analysis', reason)`.
- **Provider mode** `STATEMENT_ANALYSIS_MODE`, through the shared `resolveMode`.
- **Conformance suite** `runStatementAnalysisConformance(client, { analysed, notAnalysed }, expectedMode)`.
- **Decisioning scenario.** A full `SYN-F2-THIN` application is referred with the thin-file trigger. No decisioning code changes; the persona's bureau and income blocks drive it.
- **Docs.** `docs/integration-hub.md` names the new category; `apps/api/.env.example` gets the two variables.

## Capabilities

### New Capabilities

- `integration-hub-statement-analysis`: salary, obligations and cash-flow figures from an applicant's uploaded bank statements, the simulated provider and its personas, provider-unavailable handling, the provider-mode rules for the adapter, and its conformance suite.

### Modified Capabilities

- `decisioning-decision-pipeline`: the bureau referral requirement gains a Scenario for the F2 thin-file persona. The behaviour does not change.
- `integration-hub-credit-bureau`: `SYN-F2-THIN` joins the personas that return a hit (a thin file with one credit card).
- `integration-hub-income-verification`: `SYN-F2-THIN` joins the personas that return the declared figure as verified.

## Impact

- **Nest modules:** `integration-hub` only: a new `statement-analysis/` folder, one spread and one export in `integration-hub.module.ts`, new names in `index.ts`, persona blocks. `decisioning` gets a test, not code.
- **API contract:** no route changes; `openapi.json` is unchanged.
- **Database:** no table or migration. Nothing is stored, so ADR-0002 R1 does not apply and no tenant-isolation Scenario is needed.
- **Config:** `STATEMENT_ANALYSIS_MODE` and `STATEMENT_ANALYSIS_TIMEOUT_MS`. Every e2e test that boots `AppModule` in production with every mode set also sets the new one.
- **Dependencies:** none.

## Out of scope

- Any caller: the document request, the upload and storing or showing the result are #57.
- OCR (`LND-DOC-002`) and real statement parsing; the simulator ignores the file content.
- Validating the uploaded files (type, size, count); #57 does that.
- Hitting score 612 exactly: cold-start-v1 moves in steps of 10, so 610 (grade C) stands in for the PRD's 612.
- Retries, circuit breakers, caching, per-tenant providers (`LND-IH-002`–`006`), sandbox or live providers.
