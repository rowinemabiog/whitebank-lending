# Proposal

## Why

F6 step 01 ends with the decision pipeline publishing `ScreeningMatchFound` on a sanctions hit, but nothing receives it: F6 step 04 ("Compliance reviews AML escalation") has no record to review and no screen. This change, issue #25, creates the `compliance` module. A screening match opens an AML escalation, compliance lists and reviews it, and review marks it exported to the bank's AML system (simulated). It delivers the onboarding-screening escalation part of `LND-CMP-005`.

## What Changes

- **New `compliance` module** (ADR-0001). It subscribes to `ScreeningMatchFound` and keeps `aml_escalations`: one per screening result, holding the application id, display name, list type, the matches (list name and summary), status `open` or `exported`, and the reviewer and review time.
- **`ScreeningMatchFound` payload gains `displayName`** (ADR-0005 R5, addition only). The decision pipeline already has it from `ApplicationSubmitted`. The only subscriber is the new one.
- **`GET /v1/compliance/aml-escalations`**: the tenant's escalations, newest first. Compliance only.
- **`POST /v1/compliance/aml-escalations/{id}/review`**: no body. It sets an `open` escalation to `exported` and records the reviewer and time. An escalation that is already `exported` gets a 409 problem, and an unknown id or another tenant's id gets a 404 problem. Compliance only (ADR-0006 R4). No real export happens; the status and the screen say "(simulated)" (`LND-IH-008`).
- **Staff `aml` page** ("AML escalations"): name, application id, match, status, reviewer and time, and a "Mark reviewed and export" button on open rows.
- **Demo seed:** two synthetic escalations for the Phase 1 tenant, one open and one exported, reset to that state on every seed run.

## Capabilities

### New Capabilities

- `compliance-aml-escalations`: escalations opened from screening matches, the tenant-scoped list and review endpoints, the demo escalations, and the staff AML escalations screen.

### Modified Capabilities

- `decisioning-decision-pipeline`: "Sanctions match is escalated" adds the applicant's display name to `ScreeningMatchFound`.

## Impact

- **Nest modules:** new `compliance` (`apps/api/src/compliance/`), imported by `app.module.ts`. It imports only `platform` (auth decorators) through its `index.ts`. `decisioning` adds `displayName` when it publishes.
- **Shared code:** `common/events.ts` adds `displayName` to `ScreeningMatchFound`.
- **Database:** new table `aml_escalations` (with `tenant_id`), one generated migration.
- **API contract:** two new routes in `openapi.json`.
- **Staff app:** new `app/(shell)/aml/page.tsx` and `loading.tsx`, with a server action for the review button.
- **Dependencies:** none.

## Out of scope

- A real export to the bank's AML system and suspicious-activity reports.
- Screening before disbursement (#23) and PEP or watchlist matches from other sources.
- Clearing an escalation as a false positive (the prototype's "Cleared" status).
- A link from each row to the case: the case screen arrives with #19, which can add the link.
- The nav badge count of open escalations, pagination and status filters.
