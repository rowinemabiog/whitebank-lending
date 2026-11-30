## Why

The AML escalations list shows the reviewer as a username (`compliance`), not the staff user's name (`Diane Yu`). Every other activity history in the staff app shows display names (`LND-WF-011`: who did what and when), so the AML screen reads as a system account rather than a person (#82, `LND-CMP-005`).

## What Changes

- Reviewing an escalation records the reviewer's display name instead of their username. The reviewer's user id is still kept as the reference.
- The list and the review response return that display name in the existing `reviewedBy` field. The API shape is unchanged; only the field's meaning and its OpenAPI description change.
- The demo seed's exported escalation (`Synthetic Applicant Seven`) carries `Diane Yu` as reviewer.
- Escalations reviewed before this change keep the username they stored (no backfill).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `compliance-aml-escalations`: the reviewer is the staff user's display name in the list, the review response, the demo seed and the AML escalations screen.

## Impact

- Nest module `compliance`: `aml-escalations.service.ts` (value stored on review) and `aml-escalations.controller.ts` (OpenAPI description). `apps/api/openapi.json` regenerated.
- `apps/api/src/db/seed.ts`: seeded reviewer is the `compliance` user's display name.
- Staff app: no code change; `apps/staff/app/(shell)/aml/page.tsx` already prints `reviewedBy`.
- Tests: `apps/api/test/compliance-aml-escalations.e2e-spec.ts`, `apps/staff/e2e/compliance-aml-escalations.spec.ts`.
- No migration, no new dependency.
- Out of scope: backfilling existing reviewed rows; changing other modules.
