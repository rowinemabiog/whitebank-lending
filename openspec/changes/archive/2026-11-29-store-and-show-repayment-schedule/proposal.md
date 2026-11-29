# Proposal

## Why

The challenge demo has to end F1 and F2 with "a loan account and a repayment schedule" whose amounts reconcile exactly (#67). Today the simulated core returns only an account reference when booking creates the loan (`LND-BKG-002`), so after booking nobody can see what the borrower owes and when; the schedule exists only in the quote and the signed disclosure statement.

## What Changes

- Core loan account creation takes a value date and returns the repayment schedule core generated: per instalment its number, due date, principal, interest and total. The simulated core builds it from its own quote calculation for the same terms, so the figures match the quote and the disclosure; due dates fall monthly from the value date and roll forward to a business day.
- The checker's approval sends the booking date as value date, stores core's schedule with the booking (tenant-scoped, new table) exactly once across retries and races (`LND-BKG-004`), and returns it on the booking.
- New `GET /v1/bookings/{applicationId}` returns a booking with its schedule to the roles that open the case page (`branch`, `officer`, `approver`), to `ops`, and to `compliance` through its read-only GET access (ADR-0006 R4).
- Staff app: the booking page's "Booked in core" message gets the schedule table; the case page's Next action card on a disbursed case shows the booked loan as in the prototype (core loan account, disbursed amount, monthly instalment, paid to, booking time) with the schedule behind a collapsed toggle, labelled as taken from core at booking with its provider mode.
- ADR-0003 R1 is amended: the booking keeps the schedule core returned at account creation as a read-only snapshot, labelled with its provider mode and booking time; lending never computes balances or payments from it.

Modules: `integration-hub` (core adapter contract and simulator), `booking` (entity, migration, service, controller). Staff app pages `booking` and `case/[id]`.

Out of scope: payments against the schedule, servicing, live balances, restructuring, collections, a runtime reconciliation check or exception queue (`LND-BKG-005`), movable holidays in the simulated core's calendar.

No new dependency.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `integration-hub-core-banking`: loan account creation takes a value date and returns core's repayment schedule with business-day due dates.
- `workflow-recommendation`: the case page's Next action card shows the booked loan on a `disbursed` case instead of `No action for your role at this stage.`
- `booking-core-booking`: the checker's approval stores core's schedule exactly once and returns it; a new read endpoint returns a booking with its schedule; the booking page shows it, and the case page shows the booked loan's summary with the schedule collapsed.

## Impact

- API: `LoanAccountRequest` gains `valueDate`, `LoanAccount` gains `schedule`; `BookingDto` gains `schedule`; new `GET /v1/bookings/{applicationId}`; `apps/api/openapi.json` regenerated.
- Database: new table `repayment_schedule_lines` (migration).
- Docs: `docs/adr/0003-*.md` R1 amendment.
- Staff app: `apps/staff/app/(shell)/booking/page.tsx`, `apps/staff/app/(shell)/case/[id]/page.tsx`.
