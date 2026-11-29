# Tasks

## 1. Contracts

- [x] 1.1 Amend ADR-0003 R1 (`docs/adr/0003-core-boundary-and-money.md`): add the booking's schedule snapshot sentence and a `Amended 2026-11-29 (#67)` status note (design Decision 1). Verify: the file diff shows only that sentence and the status note.
- [x] 1.2 In `apps/api/src/integration-hub/core-banking/core-banking.ts` add `ScheduleLine` (`number`, `dueDate`, `principal`, `interest`, `total`), `LoanAccountRequest.valueDate` and `LoanAccount.schedule`, and export `ScheduleLine` from `integration-hub/index.ts`. Verify: `pnpm --filter @whitebank-lending/api typecheck` fails only at the call sites that tasks 2.x and 3.x fix.
- [x] 1.3 Add `apps/api/src/booking/repayment-schedule-line.entity.ts` (`repayment_schedule_lines`: `tenant_id`, `booking_id` FK → bookings, `number`, `due_date date`, `principal`/`interest`/`total` `numeric(18,2)` with `numericTransformer`, PK `(tenant_id, booking_id, number)`; the data source loads it through the `*.entity.ts` glob, so no module registration), then run `migration:run` and generate the migration `AddRepaymentScheduleLines`. Verify: `migration:run` applies it on a clean worktree database.
- [x] 1.4 In `bookings.controller.ts` add `ScheduleLineDto`, `BookingDto.schedule` and `BookingDetailDto extends BookingDto` (`amount`, `disbursementAccountRef`). Verify: typecheck.

## 2. Simulated core

- [x] 2.1 In `simulated-core-banking.ts` export a pure `dueDates(valueDate, n)` (k months on, clamped to month end, rolled past weekends and the fixed-date PH regular holidays), and make `createLoanAccount` return `schedule` from `quote()` with those due dates, keeping the outage check first. Verify: unit tests in `simulated-core-banking.spec.ts` for 2026-01-31 → line 1 2026-03-02 and line 24 2028-01-31, and 2026-05-12 → line 1 2026-06-15.
- [x] 2.2 Pass `valueDate` in the existing loan-account tests and add `Creating a loan account returns core's schedule`, `A due date on a weekend rolls to Monday` and `A due date on a holiday rolls to the next business day` in `apps/api/test/integration-hub-core-banking.e2e-spec.ts`. Verify: the file passes.

## 3. Booking API

- [x] 3.1 `BookingsService.approve`: send `valueDate` (today, Asia/Manila), and in one transaction run the booked `UPDATE` and, only when it affected a row, insert core's schedule lines (design Decision 6). Load the lines for the approval, checklist and replay responses; the pending list returns `[]`. Verify: the e2e tests in 3.3.
- [x] 3.2 Add `BookingsService.read` and `GET /v1/bookings/{applicationId}` (`@Roles('branch', 'officer', 'approver', 'ops')`, 404 for unknown, other tenant or no booking), returning `BookingDetailDto` with the accepted offer's amount and the disbursement account. Verify: the e2e tests in 3.4.
- [x] 3.3 In `apps/api/test/booking-core-booking.e2e-spec.ts` update `A second approval returns the same booking without booking again`, `Concurrent approvals book exactly once` and `A core outage leaves the booking in Pending checker` for the schedule, and add `The stored schedule reconciles with the offer and the signed disclosure` (principal sum = amount, interest sum = offer total interest, total sum = offer total repayable, each line's total/principal/interest found as the same-numbered row of the signed disclosure content). Verify: the file passes.
- [x] 3.4 Add `A loan officer reads a booked loan's schedule`, `A submitted, unbooked booking has an empty schedule`, `Reading a booking needs a case or booking role` and `Another tenant's booking is not visible` to `apps/api/test/booking-core-booking.e2e-spec.ts`. Verify: the file passes.
- [x] 3.5 Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the diff shows `schedule`, `ScheduleLineDto`, `BookingDetailDto` and the new GET.

## 4. Staff app

- [x] 4.1 Add `apps/staff/components/repayment-schedule.tsx` (columns #, Due date, Principal, Interest, Total; totals row summed as `BigInt` centavos; renders nothing when there are no lines) and a 2-decimal peso formatter in `apps/staff/lib/format.ts`. Verify: typecheck and lint.
- [x] 4.2 Booking page: render the schedule under the "Booked in core" message. Verify: new Playwright test `The booking screen shows the schedule after approval` in `apps/staff/e2e/booking-core-booking.spec.ts`.
- [x] 4.3 Case page: when the stage is `disbursed`, fetch `GET /v1/bookings/{applicationId}` and show in the Next action card the core loan account, disbursed amount, monthly (line 1's total), paid to, booking time, the label `From core banking at booking · <providerMode>`, and the schedule behind a collapsed `Show repayment schedule` toggle. Verify: new Playwright test `The case page shows the booked loan` in `apps/staff/e2e/booking-core-booking.spec.ts`.
- [x] 4.4 Make sure the existing booking-screen tests (`Approving from the booking screen books the loan`, `A core outage shows an error and keeps the booking waiting`) still pass unchanged. Verify: `apps/staff/e2e/booking-core-booking.spec.ts` passes.

## 5. Docs and checks

- [x] 5.1 Update any docs that describe `createLoanAccount` or the booking response (grep `docs/` for `createLoanAccount` and `coreLoanReference`). Verify: grep shows no stale description.
- [x] 5.2 Run `pnpm format:check`, `pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: all pass.
