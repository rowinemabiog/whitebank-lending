## Why

Compliance lands on Audit log after sign-in, but Audit log is not built: the first screen Diane Yu sees says "Not in this release" (#81, follow-up to #75). AML escalations (`LND-CMP-005`) is built and is compliance's own work queue, so it is where the role starts its work in this release (`LND-PLT-001`).

## What Changes

- `compliance` lands on **AML escalations** instead of Audit log after sign-in, when opening the staff app's root, when opening a route outside their navigation, and in the "Not found" page's link back.
- Every other role's landing page is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-staff-shell`: "Landing page per role (LND-PLT-001)" names AML escalations for compliance, in the requirement and in the Scenario "Each role lands on its landing page".

## Impact

- Staff app only: `apps/staff/lib/nav.ts` (the role-to-landing map) and `apps/staff/e2e/platform-staff-shell.spec.ts`.
- No Nest module, API, `openapi.json`, migration or dependency changes.
- Out of scope: building Audit log; the landing pages of `collections` (Collector queue), `risk` (Decisioning dashboard) and `admin` (Products), which have no built screen in their navigation; the PRD §4.1 table, which stays as product intent.
