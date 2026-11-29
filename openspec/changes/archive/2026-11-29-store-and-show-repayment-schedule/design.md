# Design

## Context

See proposal.md for why. Today:

- `SimulatedCoreBanking.createLoanAccount` (`apps/api/src/integration-hub/core-banking/simulated-core-banking.ts`) returns `{ providerMode, loanReference }`. `quote()` already builds an exact `Decimal` schedule (period, installment, principal, interest, balance). The disclosure statement renders that quote's schedule, and the offer stores its summary figures.
- `BookingsService.approve` (`apps/api/src/booking/bookings.service.ts`) calls core outside any transaction, then a single `UPDATE bookings … WHERE booked_at IS NULL` decides which approval wins (`LND-BKG-004`).
- ADR-0003 R1 forbids storing schedules as a system of record, but allows "a read-only cache with a timestamp" of post-booking views.
- `BusinessDaysService` (platform) uses the tenant's holiday calendar, which is loaded for 2026 and 2027 only.
- In the staff app, `ops` and `opssup` cannot open the case page (route `apps`). `GET /v1/cases/{id}` serves `branch`, `officer` and `approver`. The booking module imports workflow, so workflow cannot import booking.

## Goals / Non-Goals

**Goals:**

- Core's schedule is the only source: lending never recomputes it.
- The stored schedule reconciles to the centavo with the offer and the signed disclosure. This is proven by tests.
- Exactly one schedule per booking, using the same mechanism that already guards the booking references.

**Non-Goals:**

- Live reads from core after booking.
- Payments, balances or servicing from the stored schedule.
- A runtime reconciliation check.

## Decisions

1. **ADR-0003 R1 is amended in this PR.** One sentence: the booking keeps the schedule core returned at account creation, as a read-only snapshot labelled with its provider mode and booking time; lending never computes balances or payments from it. Why: it follows the #20/#21 precedent and is honest about the ADR, so no silent violation.
2. **The schedule comes from core's account-creation response.** `LoanAccount` gains `schedule: ScheduleLine[]` (`number`, `dueDate` as `YYYY-MM-DD`, `principal`, `interest`, `total`, all `Decimal`). The simulator builds it by calling its own `quote()` for the same terms and mapping `period → number` and `installment → total`, so it matches the quote and the disclosure by construction. The outage check still runs first.
3. **`LoanAccountRequest` gains `valueDate` (`YYYY-MM-DD`).** Booking sends today's date in Asia/Manila (`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' })`). Why: real cores take a value date. It also makes the simulator deterministic, so spec scenarios can name exact due dates.
4. **Due dates come from the simulator's own calendar.**
   - Line k falls due k months after the value date, on the month's last day when that day does not exist.
   - It then rolls forward past Saturdays, Sundays and the fixed-date PH regular holidays (01-01, 04-09, 05-01, 06-12, 11-30, 12-25, 12-30).
   - The logic is a pure exported function, `dueDates(valueDate, n)`, unit-tested in `simulated-core-banking.spec.ts`.
   - Why: core is a separate system with its own calendar. The tenant calendar stops at 2027, and integration-hub should not depend on platform.
5. **Storage: table `repayment_schedule_lines` in the booking module.**
   - Columns: `tenant_id uuid`, `booking_id uuid` (FK → `bookings.id`), `number int`, `due_date date`, and `principal`, `interest`, `total` as `numeric(18,2)` with `numericTransformer`.
   - The primary key is `(tenant_id, booking_id, number)`.
   - `due_date` is a plain `date` column typed as a `YYYY-MM-DD` string, like `applications.birth_date`. node-postgres turns it into a local-midnight Date and TypeORM turns it back into text with local getters, so it round-trips on any host's time zone. Only the raw query in `BusinessDaysService` needed `to_char`.
   - No balance column, because R1 says lending never stores balances.
6. **Exactly-once: the lines are inserted in the same transaction as the winning booked `UPDATE`, and only when it affected one row.**
   - The core calls stay before the transaction (see memory: no service reads inside transactions).
   - A loser's `UPDATE` blocks until the winner commits, then affects 0 rows and inserts nothing.
   - A core outage throws before the transaction, so nothing is stored.
7. **Contract.**
   - `BookingDto` gains `schedule: ScheduleLineDto[]` (money as decimal strings, `dueDate` as a date string). It is empty until the loan is booked.
   - The approval, checklist and new read responses load the lines. The pending list returns `[]` without a query, because those bookings are unbooked.
   - New `GET /v1/bookings/{applicationId}` with `@Roles('branch', 'officer', 'approver', 'ops')`; `compliance` also reads it through the guard's GET rule (ADR-0006 R4). It returns 404 for an unknown application, another tenant's application or one with no booking.
   - Route order: it is declared so it does not clash with `GET ready` and `GET pending`, since `ParseUUIDPipe` with 404 would reject those words anyway, and the static routes are declared first.
8. **Staff UI.**
   - A shared `apps/staff/components/repayment-schedule.tsx` renders the table: #, Due date, Principal, Interest, Total, with a totals row.
   - Totals are summed as `BigInt` centavos from the 2-decimal strings, never a JS `number` (ADR-0003 R2). No new dependency.
   - The booking page renders it under the "Booked in core" message.
   - The case page fetches the booking only when `stage === 'disbursed'`. Its Next action card copies the prototype's list: Core loan account, Disbursed, Monthly (line 1's total), Paid to (see Decision 9), Booked (the booking time). The label reads `From core banking at booking · <providerMode>`. Money with centavos uses a new 2-decimal peso formatter. The case page leads with the prototype's summary and keeps the table behind a native `<details>` toggle, `Show repayment schedule` (changed in review on #70): booked loans leave the Booking lists and officers cannot open Booking, so the case page is the only way back to the schedule.
   - The table renders only when lines exist, because bookings made before this change have none.
9. **"Disbursed" and "Paid to" on the case page come from the read endpoint.** `CaseDetailDto` has no disbursement account, and its `amount` is the requested amount, which a counter-offer can change. So `GET /v1/bookings/{applicationId}` returns `BookingDetailDto extends BookingDto` with `amount` (the accepted offer's amount, the one disbursed) and `disbursementAccountRef`, read through the existing `inspect()`. The other booking responses keep `BookingDto`.

10. **The Next action card's fallback changes.** `workflow-recommendation` says the card reads `No action for your role at this stage.` on any other stage. A delta adds the `disbursed` case, pointing to `booking-core-booking`, so the two specs don't contradict each other.

## Rejected

- **Read the schedule live from core** (`getLoanSchedule`): it needs a new core call and a new adapter method, and the issue asks for a stored schedule.
- **Recompute the schedule locally from the offer:** that duplicates core logic, which is exactly what R1 exists to prevent.
- **Use the tenant's holiday calendar (`BusinessDaysService`) for due dates:** it is lending's calendar, not core's, it ends in 2027, and it would make integration-hub depend on platform.
- **A jsonb schedule column on `bookings`:** it would be atomic for free, but R2 requires money in `numeric` columns.
- **A runtime reconciliation check at booking:** core has already created the account by then, so a mismatch has nowhere good to go. That belongs to `LND-BKG-005`.
- **Show the schedule on the case page only** (the prototype has no schedule table): the checker cannot open the case page, and the issue's acceptance wants the checker to see it after approving.
- **Always-open schedule table on the case page:** first built; changed in review on #70 so the case page leads with the prototype's summary.
- **Summary only on the case page:** tried in review on #70; it left no way back to a booked loan's schedule, since booked loans leave the Booking lists and officers cannot open Booking.
- **Embed the booking in the case response:** it creates a booking ↔ workflow import cycle.
- **Store the remaining balance per line:** R1 forbids stored balances, and the issue's line fields exclude it.

## Risks / Trade-offs

- [Two approvals racing across midnight in Manila send different value dates] → only the winner's schedule is stored, and the loser stores nothing. A real core keys the schedule by idempotency key.
- [The simulator ignores movable holidays (Holy Week, Eid) and special non-working days] → it is labelled `simulated`, and a real core uses its own calendar.
- [A dev database with loans booked before this change shows no schedule] → the table renders only when lines exist. The seed has no booked loans.

## Migration Plan

One additive migration creates `repayment_schedule_lines` (generated after `migration:run`). Rollback is `migration:revert`, which drops the table. No backfill is needed.
