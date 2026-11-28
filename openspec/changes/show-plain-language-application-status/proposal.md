# Show borrowers a plain-language application status

## Why

Issue #24 (F6 step 03, also F1): borrowers in the WhiteBank apps cannot see where their application stands. A declined borrower gets no respectful message or reason. `LND-SS-001` asks for a status tracker with plain-language stages and next actions. `LND-DEC-007` and `LND-AIS-003` ask for borrower-safe decline reasons. Decisioning already stores those reasons, and workflow already tracks the stage, but no channel route shows either to the borrower.

## What Changes

- New channel route `GET /v1/applications/{id}/status`. It returns the application id, a borrower stage (`in_review`, `offer_ready`, `signing`, `preparing_loan`, `disbursed`, `declined`), a plain-language message, a next action (`{ code, label }` or none), and decline reasons (`{ code, text }[]`, empty unless declined). It reads the workflow case stage. Score, grade, rule names, triggers and AML details never appear.
- Only the application's own tenant and borrower (customer reference) can read it. Anyone else gets a 404 problem.
- `workflow` exports a read-only stage lookup by application. `decisioning` exports a helper that turns borrower reason codes into borrower text. `ai-scoring` exports its `REASONS` borrower text so decisioning can use it. `POLICY_REQUIREMENTS_NOT_MET` gets borrower text.
- `apps/api/openapi.json` gains the route and its schemas.

## Capabilities

### New Capabilities

- `self-service-application-status`: the borrower's plain-language application status, with its next action and borrower-safe decline reasons, read through the channel API (`LND-SS-001`, `LND-DEC-007`, `LND-AIS-003`).

### Modified Capabilities

None. Workflow, decisioning and ai-scoring each gain one in-process export. Their specified behavior does not change.

## Impact

- **Modules:**
  - `self-service`: new status controller and service.
  - `workflow`: exports a `stageOf` read so self-service does not copy the case state machine.
  - `decisioning`: exports `borrowerReasons`, which holds the policy reason text.
  - `ai-scoring`: exports `REASONS` from its index.
- **API:** one new channel route. No migration, no new events, no new dependency.
- **Out of scope:** push, SMS and email notifications (`LND-NTF-001`), webhooks, information requests (`LND-WF-007`), per-tenant or per-language copy, and a staff view.
