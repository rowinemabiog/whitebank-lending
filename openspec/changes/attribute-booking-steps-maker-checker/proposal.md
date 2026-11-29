# Proposal

## Why

In the F1/F2 click-through (#74), the booking records disagree with each other and hide who did the work. The case history credits `System` with both booking steps instead of the maker and the checker (`LND-WF-011`, `LND-WF-005`, `LND-CMP-011`). The Ready to book and Waiting for checker lists show the requested amount, while the checklist, core booking and schedule use the accepted counter-offer (`LND-BKG-001`). After booking, the checklist card is titled with the application id instead of the applicant's name.

## What Changes

- `BookingSubmitted` gains `makerName` and `LoanBooked` gains `checkerName`: the staff user's display name, added by addition only (ADR-0005 R5).
- The case activity entries for those two transitions name the maker and the checker instead of `System`. Every other event-driven entry still says `System`.
- `GET /v1/bookings/ready` and `GET /v1/bookings/pending` return the accepted offer's amount and tenor, falling back to the requested terms only when no accepted offer exists. `pending` gains `tenorMonths`.
- `GET /v1/bookings/{applicationId}/checklist` gains the applicant's `displayName`. The `booking` page titles its card with it, including after booking.

Out of scope:

- The case page header keeps showing the requested amount and tenor (it is documented as the requested amount, and a booked case's Next action card already shows the disbursed amount).
- The Ready to book and Waiting for checker tables keep their single Amount column, now showing the accepted amount. No tenor column is added (the prototype has none).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-case-tracking`: the booking submission and loan-booked activity entries name the maker and the checker.
- `booking-pre-booking-checklist`: `BookingSubmitted` carries the maker's name. The ready and pending lists show the accepted terms. The checklist returns the applicant's display name.
- `booking-core-booking`: new requirements: `LoanBooked` carries the checker's name, and the booking card is titled with the applicant's name (including after booking).

## Impact

- `apps/api/src/common/events.ts`: two payload fields.
- `booking` module: publishes the names, maps the list amounts from the accepted offer, adds `displayName` to the checklist DTO.
- `self-service` module: `OffersService` exposes the accepted terms for a set of applications in one query (booking reads offers only through this exported service, ADR-0001 R2).
- `workflow` module: `CasesService` uses the payload name as the actor for the two booking transitions.
- `apps/staff/app/(shell)/booking/page.tsx`: card title from the checklist response.
- `apps/api/openapi.json`: regenerated (`ChecklistDto.displayName`, `PendingBookingDto.tenorMonths`).
- No migration, no new dependency.
