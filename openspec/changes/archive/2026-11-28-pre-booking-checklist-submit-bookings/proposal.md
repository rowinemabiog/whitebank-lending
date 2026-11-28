# Proposal

## Why

F1 step 05 has loan operations confirm that a signed case is ready and submit it for a supervisor's check, but nothing does that yet. Documents (#21) publishes `AgreementSigned` and workflow moves the case to `booking`, and workflow already moves a case from `booking` to `pending_checker` on `BookingSubmitted`, yet no module checks a case before booking or publishes `BookingSubmitted`. This change, issue #22, creates the `booking` module. It delivers `LND-BKG-001` (the pre-booking checklist) and the maker half of `LND-WF-005` (maker-checker on booking); the checker half and the core booking are #23.

## What Changes

- **New `booking` module** (ADR-0001), with three staff routes for loan operations (`@Roles('ops')`; `compliance` reads through ADR-0006 R4):
  - `GET /v1/bookings/ready`: the tenant's cases in stage `booking`.
  - `GET /v1/bookings/pending`: the tenant's submitted bookings waiting for the checker, with maker and idempotency key.
  - `GET /v1/bookings/{applicationId}/checklist`: four items computed live from exported services: Approvals complete (offer accepted), Documents signed (certificate present, every document verified), KYC passed (the decision record's KYC outcome) and Disbursement account present (the application's account); plus the booking once submitted.
  - `POST /v1/bookings/{applicationId}`: the maker submits with a required `Idempotency-Key` header. A passing checklist gives 201 with the booking and one `BookingSubmitted`; the same key again gives 200 with the same booking; a different key after submission gives 409; a failing checklist gives 422 listing the failed items in `errors`.
- **Staff `booking` page:** Ready to book table, the selected case's checklist with "Submit booking for checker", and a read-only Waiting for checker table, per the prototype.
- **`workflow` exports a stage query:** `CasesService.inStage(tenantId, stage)` lists the tenant's cases in one stage.
- **`platform` adds `displayName` to `StaffPrincipal`**, so the booking stores the maker's name.

## Capabilities

### New Capabilities

- `booking-pre-booking-checklist`: the ready list, the four-item pre-booking checklist, the maker's idempotent submission that publishes `BookingSubmitted`, the waiting-for-checker list, role and tenant limits, and the staff `booking` page.

### Modified Capabilities

None. `workflow-case-tracking` already moves the case to `pending_checker` on `BookingSubmitted`; the demo seed does not change.

## Impact

- **Nest modules:**
  - new `booking` (`apps/api/src/booking/`), imported by `app.module.ts`. It uses, each through its `index.ts`: `intake` (`IntakeService.get`: customer reference, disbursement account), `self-service` (`OffersService.get`: acceptance and terms), `documents` (`DocumentsService.listForApplication`: certificate and verified flags), `decisioning` (`DecisionsService.findByApplication`: KYC outcome), `workflow` (`CasesService.inStage`) and `platform` (`@Roles`, `@CurrentStaff`);
  - `workflow`: new exported method `inStage`; no behavior change;
  - `platform`: `StaffPrincipal.displayName`, filled by the `AuthGuard` from the staff user it already loads.
- **Shared code:** `formatAmount` moves from `documents/templates.ts` to `common/money.ts` (design decision 15). `BookingSubmitted { applicationId, bookingId }` already exists in `common/events.ts` and keeps its payload.
- **Database:** new table `bookings` with `tenant_id` and `UNIQUE (tenant_id, application_id)`, in one migration.
- **API contract:** four new routes in `openapi.json`.
- **Staff app:** new `app/(shell)/booking/page.tsx` and `loading.tsx`. `playwright.config.ts` gives the test API server the dev channel client from `apps/api/.env.example`, so the staff submit test can create its own signed case in CI.
- **Dependencies:** none.

## Out of scope

- Straight-through booking (no staff touch where the tenant allows it): a future tenant setting. Wave 1 is maker-checker only.
- The checker's approval, core loan creation and disbursement (`LND-BKG-002` to `LND-BKG-004`): #23.
- Collateral checklist items (LTV, lien, insurance) and other conditions precedent of `LND-BKG-001` (no module records them yet), booking exceptions (`LND-BKG-005`).
- A live core check of the disbursement account: core booking in #23 validates it.
- The prototype's KPI tiles (bank-wide booked today, median approval to cash) and the SLA column.
- New case activity entries: workflow already records the `BookingSubmitted` transition.
