## Why

The branch officer and the loan officer land on Work queues after sign-in, but Work queues (`LND-WF-002`) is not built: the first screen they see says "Not in this release". This was found in the F1/F2 click-through on the deployed demo (#75), where it is the first thing a judge sees. All applications is built and is where both roles start their work in this release.

## What Changes

- `branch` and `officer` land on **All applications** instead of Work queues after sign-in, when opening the staff app's root, when opening a route outside their navigation, and in the "Not found" page's link back.
- Every other role's landing page is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-staff-shell`: "Landing page per role (LND-PLT-001)" names All applications for branch and loan officers; the two Scenarios of "Routes outside the role's navigation (LND-PLT-001)" that use the `branch` persona now expect All applications.

## Impact

- Staff app only: `apps/staff/lib/nav.ts` (the role-to-landing map) and `apps/staff/e2e/platform-staff-shell.spec.ts`.
- No Nest module, API, `openapi.json`, migration or dependency changes.
- Out of scope: building Work queues (`LND-WF-002`); changing any other role's landing page; the PRD §4.1 table, which stays as product intent.
