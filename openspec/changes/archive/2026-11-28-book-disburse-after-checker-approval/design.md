# Design

## Context

- `booking` (#22) stores one `bookings` row per application on the maker's submission, publishes `BookingSubmitted`, and workflow moves the case to `pending_checker`. `BookingsService.checklist()` computes the four checklist items live and returns the booking.
- `workflow` already moves `pending_checker` → `disbursed` on `LoanBooked { applicationId, bookingId, coreLoanReference }` (`cases.service.ts:70`), and `self-service` already shows the disbursed status. Nothing publishes `LoanBooked` yet.
- `CoreBankingClient` (`integration-hub/core-banking/core-banking.ts`) has `getCustomer` and `quote`. Simulated outages use reserved synthetic values (`SIM-OUTAGE`, `SYN-OUTAGE`) and throw `CoreUnavailable` (a 503).
- The accepted terms live on the offer (`OffersService.get`: `coreProductCode`, `amount`, `tenorMonths`, `annualRate`); the customer reference and disbursement account on the application (`IntakeService.get`).
- The seed gives `opssup` (Ella Reyes) roles `ops` and `opssup`, and `ops` (Marco Bautista) role `ops` only. `@Roles()` allows a user holding any listed role.

## Goals / Non-Goals

**Goals:** the checker's approval route, core account creation and disbursement in the simulator, exactly-once booking under retries and races, segregation of duties, core-outage handling, and the checker's view of the `booking` page.

**Non-Goals:** AML before disbursement, the exception queue and reconciliation, split or third-party disbursement, fee netting, a confirm modal, seed changes.

## Decisions

1. **AML before disbursement (`LND-CMP-005`) is deferred to its own issue.** Why: a match needs a new blocking path and an escalation hand-off, doubling this issue's scope; AML already runs at decision (F1 step 02), and F1 steps 05–06 do not mention a second screening.
2. **Simulated outage: `createLoanAccount` throws `CoreUnavailable` when the settlement account is `SYN-ACCT-OUTAGE`.** The route returns that 503 problem, stores nothing and publishes nothing; the case stays `pending_checker`. Why: follows the reserved-value pattern of the other simulated outages, and the test only needs an application whose disbursement account is `SYN-ACCT-OUTAGE` (intake does not check it against core).
3. **The simulator is idempotent without state: references derive from the key.** `loanReference = 'SIM-LN-' + first 10 hex of sha256(key)` (upper case), `disbursementReference = 'SIM-DSB-' + …` the same way. Why: the same key returns the same reference even after a restart, with no in-memory map to lose; `node:crypto` is stdlib.
4. **Exactly once without a lock held across the core call.** The service calls core with keys `<bookingId>-account` and `<bookingId>-disbursement`, then runs `UPDATE bookings SET … WHERE id = $1 AND tenant_id = $2 AND booked_at IS NULL RETURNING id`. Only the request whose update returns a row publishes `LoanBooked` (ADR-0005 R2: after the write commits) and answers 201; any other request re-reads and answers 200 with the stored booking. Why: two racing checkers send core the same keys and get the same references, so core books once and lending stores once; no transaction stays open during an external call.
5. **Order of checks in `POST /v1/bookings/{applicationId}/approval`:** role guard (`opssup`, else 403) → unknown or other tenant's application 404 → no booking 409 → caller is the maker 403 → already booked 200 with the booking → checklist not ready 422 listing failed labels → core account → core disbursement → conditional update. Why: the maker always gets 403, even on a booked case; a replay never calls core; the checklist re-run stops a submission that went stale before core is touched.
6. **No `Idempotency-Key` header on approval.** The booking id is the key. Why: the maker's key already guards the one submission, and the booking id is stable across any retry from any client.
7. **Six nullable columns on `bookings`:** `checker_user_id uuid`, `checker_name text`, `core_loan_reference text`, `disbursement_reference text`, `provider_mode text` (`CHECK IN ('simulated','sandbox','live')`), `booked_at timestamptz`, with one `CHECK` that all six are null or all six set. The amount is not copied; it is the accepted offer amount. Why: one row per application already exists; the all-or-none check makes a half-booked row impossible.
8. **The accepted amount is disbursed in full, to the application's disbursement account.** Why: the issue, the prototype ("disbursed ₱150,000") and F1 say so; fees have no spec yet.
9. **`BookingDto` gains `checkerName`, `coreLoanReference`, `disbursementReference`, `providerMode`, `bookedAt`, each nullable.** The approval returns it; `PendingBookingDto` and `ChecklistDto.booking` carry it unchanged. Why: additive (ADR-0004 R1); the page reads the outcome from the checklist route it already calls.
10. **Core terms:** `createLoanAccount({ idempotencyKey, borrowerRef: application.customerRef, coreProductCode, principal: offer.amount, tenorMonths, annualRate, settlementAccountRef: application.disbursementAccountRef })` and `disburse({ idempotencyKey, loanReference, amount: offer.amount, toAccountRef: application.disbursementAccountRef })`, each returning its reference and `providerMode`. The booking stores the disbursement's mode (both come from one provider). Why: the terms the borrower accepted and signed are the ones booked (ADR-0003: figures match what is booked).
11. **Staff page, checker view (prototype `SCREENS.booking`):**
    - `opssup` (from `getMe().roles`): the second table is titled "Waiting for your check"; with no `?application=`, the first pending booking is selected, else the first ready case.
    - A selected case with an unbooked booking shows the card "Booking check · <name>" with the existing maker-and-key note, the checklist, "Creates the loan account in core with the approved terms (<Approvals complete detail, e.g. 150,000.00 / 24 months>) and releases the funds." and, for `opssup`, an "Approve and book" form. Others see "A loan operations supervisor approves bookings." No confirm modal.
    - A booked case shows "Booked in core: <coreLoanReference> (<providerMode>). Disbursed to <account>, reference <disbursementReference>. Approved by <checkerName>." The amount is the Approvals complete line above it.
    - The inline server action POSTs the approval, then `redirect('/booking?application=<id>[&error=<code>]')`: 403 → `maker` ("You prepared this booking; a different user must approve it."), 503 → `core` ("Core banking is unavailable. Nothing was disbursed; the booking is still waiting for checker."), 422 → `checklist` ("The checklist no longer passes; nothing was booked."), 404 and 409 → `stale` ("This booking is no longer waiting for approval; nothing was booked."). 200 and 201 redirect without an error; only known codes render a banner. Any other status throws. The banner renders above the grid with `role="alert"`.
      Why: matches the prototype's copy and layout with server components only; the error is visible without a persisted error column (`LND-BKG-005` is out of scope).
12. **Spec layout:** new `booking-core-booking`; ADDED requirements on `integration-hub-core-banking`; MODIFIED `booking-pre-booking-checklist` for two requirements #22 stated too broadly for a checker: the role rule ("`ops` may call every booking route") now excepts the approval, and the Booking screen requirement hands `opssup` users to the checker's view (title and default selection). Their existing Scenarios are unchanged and still hold; the new behavior is tested by the `booking-core-booking` Scenarios. Why: one capability per concern, and no spec left contradicting another.
13. **No seed change.** The F1 demo runs `ops` submitting Synthetic Applicant Eleven, then `opssup` approving it. Tests create their own applicants, never named "Synthetic Applicant …" (they share the worktree database).
14. **Staff tests share one applicant helper.** `signedApplicant` moves from `booking-pre-booking-checklist.spec.ts` to `apps/staff/e2e/applicants.ts`, taking an optional disbursement account. Why: the new spec needs the same signed case, once with `SYN-ACCT-OUTAGE`.
15. **Docs:** the Core banking section of `docs/integration-hub.md` gains `createLoanAccount` and `disburse` (references from the key) and the reserved settlement account `SYN-ACCT-OUTAGE`. Why: it lists the simulator's reserved outage values today.

## Rejected

- **AML screening in this change:** see decision 1.
- **An in-memory map of keys in the simulator:** lost on restart, so a retry after a crash would create a second simulated account; the hash gives the same guarantee with no state.
- **A row lock (`SELECT … FOR UPDATE`) held across the core calls:** keeps a transaction open during an external call and still needs idempotent core keys for crash retries.
- **An `Idempotency-Key` header on approval:** the booking id is already a stable key.
- **A `status` or `last_error` column on `bookings`:** belongs with the exception queue (`LND-BKG-005`).
- **A confirm modal:** needs a client component; the consequence is stated next to the button.
- **Hiding "Approve and book" from the maker:** the page would need the maker's user id; the API's 403 shown as a banner says why instead.
- **Filtering booked bookings out of the pending list:** changes `booking-pre-booking-checklist`; the case stage moves on `LoanBooked` within milliseconds.
- **Seeding a pending booking:** the demo can submit Eleven, and Playwright creates its own applicants.

## Risks / Trade-offs

- [Core created the account but the disbursement call failed] → nothing is stored; the checker's retry sends the same keys, gets the same account and disburses once. No partial disbursement exists in lending.
- [`LoanBooked` is lost (at-most-once bus)] → the booking is stored as booked but the case stays `pending_checker` and in the waiting list; a further approval returns 200 with the stored booking and publishes nothing. Same accepted trade-off as every other subscriber.
- [The redirect can render before workflow moves the case] → the booked case may show in the waiting list for one render; the detail card already shows it booked. The Playwright test waits for the table to update.
- [The simulator cannot tell "same key, different terms"] → a real core rejects it; lending never reuses a key with other terms, because keys derive from the booking id and the terms from the one accepted offer.
- [Each Playwright run leaves extra disbursed or pending cases named `Synthetic Booking Applicant …`] → no other suite counts them; `wt.sh resetdb` clears them.
