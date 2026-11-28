# Proposal

## Why

F1 step 06 has core banking create the loan account and disburse ₱150,000 once a loan operations supervisor approves the booking, but nothing does that yet. Issue #22 lets the maker submit a booking (case stage `pending_checker`), and workflow already moves a case from `pending_checker` to `disbursed` on `LoanBooked`, yet no route lets a checker approve, the core adapter cannot create an account or disburse, and nothing publishes `LoanBooked`. This change, issue #23, delivers `LND-BKG-002` (create the loan account in core with the approved terms, store the reference), `LND-BKG-003` (disburse to the borrower's account), `LND-BKG-004` (idempotent booking), the checker half of `LND-WF-005` and `LND-CMP-011` (segregation of duties: the maker never checks their own booking).

## What Changes

- **Core adapter (`integration-hub`):** `CoreBankingClient` gains `createLoanAccount` and `disburse`, each idempotent by a caller key and labelled with its provider mode. The simulator derives each reference from the key (`SIM-LN-…`, `SIM-DSB-…`), so the same key always returns the same account or disbursement, and fails account creation as core-unavailable for the reserved settlement account `SYN-ACCT-OUTAGE`.
- **`POST /v1/bookings/{applicationId}/approval`** (`@Roles('opssup')`): re-runs the checklist, creates the core loan account with the accepted offer's terms, disburses the accepted amount to the application's disbursement account, stores the checker, core loan reference, disbursement reference, provider mode and booking time on the booking, and publishes one `LoanBooked`. The first approval returns 201; any later approval returns 200 with the same booking and publishes nothing. The maker gets 403, an unsubmitted application 409, a failing checklist 422, a core outage 503 with nothing stored.
- **`BookingDto` gains** `checkerName`, `coreLoanReference`, `disbursementReference`, `providerMode` and `bookedAt` (null until booked), so the checklist and pending routes show the outcome.
- **Staff `booking` page:** for `opssup`, the table reads "Waiting for your check", the default selection is the first pending booking, and a pending case shows a "Booking check" card with maker, key, checklist, what booking does, and "Approve and book". Errors (maker, outage) show as a banner; a booked case shows its core reference labelled simulated and the amount disbursed.

## Capabilities

### New Capabilities

- `booking-core-booking`: the checker's approval that books the loan in core and disburses exactly once, segregation of duties, idempotent retries, core-outage handling, tenant limits, and the checker's view of the staff `booking` page.

### Modified Capabilities

- `integration-hub-core-banking`: adds loan account creation and disbursement, each idempotent by key, the simulated outage for account creation, and their provider-mode label.
- `booking-pre-booking-checklist`: the role rule excepts the approval (only `opssup`), and the Booking screen hands `opssup` users to the checker's view. Existing Scenarios are unchanged.

## Impact

- **Nest modules:**
  - `integration-hub`: two new methods and result types on `CoreBankingClient`, implemented by `SimulatedCoreBanking`; new types exported from `index.ts`.
  - `booking`: new approval route and service method; imports `IntegrationHubModule`; uses `OffersService.get` (terms: core product code, amount, tenor, rate) and `IntakeService.get` (customer reference, disbursement account), which it already imports.
  - `workflow`, `self-service`: no change; they already react to `LoanBooked`.
- **Shared code:** none. `LoanBooked { applicationId, bookingId, coreLoanReference }` already exists in `common/events.ts` and keeps its payload.
- **Database:** one migration adding six nullable columns to `bookings` (`checker_user_id`, `checker_name`, `core_loan_reference`, `disbursement_reference`, `provider_mode`, `booked_at`) with a check that they are all set or all null, and a check on the provider mode.
- **API contract:** one new route; `BookingDto` (and `PendingBookingDto`, `ChecklistDto.booking`) gain five fields.
- **Staff app:** `app/(shell)/booking/page.tsx` changes; no new component. `signedApplicant` moves to `apps/staff/e2e/applicants.ts`.
- **Docs:** `docs/integration-hub.md` Core banking section.
- **Dependencies:** none (`node:crypto` for the simulator's key hash).

## Out of scope

- AML screening before disbursement (`LND-CMP-005`): deferred to its own issue; screening runs at decision.
- Booking exception queue and reconciliation (`LND-BKG-005`): an outage is shown to the checker only, not stored.
- Split or third-party disbursement (`LND-BKG-003` dealer, developer), fee netting: the accepted amount goes in full to the borrower's account.
- Straight-through booking, a confirm modal before approval, demo seed changes.
- A sandbox or live core provider for the new methods.
