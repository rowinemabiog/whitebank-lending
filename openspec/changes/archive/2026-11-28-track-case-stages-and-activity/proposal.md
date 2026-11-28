# Proposal

## Why

F1 steps 01–06 and F6 step 02 move one application from submission to disbursement or decline, but nothing tracks where it is. Staff have no list of applications, and no history says what happened to a case. This change, issue #15, creates the `workflow` module. Domain events drive each case through a fixed set of stages, every transition is logged, and staff get the `apps` screen. It delivers the fixed-stage part of `LND-WF-001` and `LND-WF-011` (activity history with stage before and after).

## What Changes

- **New `workflow` module** (ADR-0001). It subscribes to the `common/events.ts` events and keeps:
  - `cases`: one per application, holding display name, product code and version, amount, tenor, channel and stage;
  - `case_activity`: one row per transition, holding actor, action, time, stage before and after, and the event id.
- **Fixed stages, moved by events:**
  - `ApplicationSubmitted` creates a **Submitted** case.
  - `DecisionMade` moves the case to **Offer** (approved), **Review** (referred) or **Declined** (declined), from Submitted or Review.
  - `OfferAccepted` moves Offer to **Documentation**.
  - `AgreementSigned` moves Documentation to **Booking**.
  - `BookingSubmitted` moves Booking to **Pending checker**.
  - `LoanBooked` moves Pending checker to **Disbursed**.

  An event for an unknown application, or one that doesn't fit the current stage, changes nothing and logs a warning without personal data. Each transition logs a `System` activity.

- **`GET /v1/cases?status=open|closed|all`** (default `open`, newest first). Closed means Declined or Disbursed. Allowed roles are the `apps` NAV roles: branch, officer, approver, and compliance through ADR-0006 R4.
- **`GET /v1/cases/{id}`** returns the case and its activity, oldest first. It is API only.
- **Staff `apps` page** with In progress, Closed and All tabs. Its table has Applicant, Product, Amount, Stage and Submitted columns.
- **Demo seed:** five synthetic cases with activity, used by the staff e2e tests and demos. The Playwright API server now runs the seed.

## Capabilities

### New Capabilities

- `workflow-case-tracking`: cases created and moved through fixed stages by domain events, an activity entry per transition, tenant-scoped case list and case detail endpoints, and the staff All applications screen.

### Modified Capabilities

None. `platform-staff-shell` already says a screen with its own page replaces the unbuilt placeholder.

## Impact

- **Nest modules:** new `workflow` (`apps/api/src/workflow/`), imported by `app.module.ts`. It imports `platform` (auth decorators) and `products` (`ProductsService.list` for product names) through their `index.ts`.
- **Database:** new tables `cases` and `case_activity` (both with `tenant_id`), in one generated migration. There is no foreign key to intake's application table: intake (#16) is built in parallel, and modules don't share tables.
- **API contract:** two new routes in `openapi.json`.
- **Staff app:** new `app/(shell)/apps/page.tsx` and `loading.tsx`. New small Tailwind components for tabs, the table and the stage pill in `components/`. `playwright.config.ts` runs the demo seed.
- **Dependencies:** none. shadcn is still not installed: three small components don't justify it yet.

## Out of scope

- Configurable stages per product (the rest of `LND-WF-001`); the prototype's Checks and Approval stages, which no event drives yet.
- Queues and assignment (`LND-WF-002`), SLA (`LND-WF-003`), withdrawal and expiry (`LND-WF-012`).
- `ScreeningMatchFound` handling and the AML escalation (compliance, later).
- Staff actions as activity actors; the case screen (`case` route); row links from the list.
- Pagination and tab counts.
- An outbox: a crash between commit and delivery can still leave a case missing (ADR-0005 Consequences).
