# Tasks

## 1. Schema and contracts

- [ ] 1.1 In `integration-hub/core-banking/core-banking.ts`, add `LoanAccountRequest`, `LoanAccount { providerMode, loanReference }`, `DisbursementRequest`, `Disbursement { providerMode, disbursementReference }` and the abstract `createLoanAccount` and `disburse` on `CoreBankingClient` per design decision 10; export the new types from `integration-hub/index.ts`. Verify: typecheck passes.
- [ ] 1.2 In `booking/booking.entity.ts`, add the six nullable columns and the two checks of design decision 7. Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/AddBookingCoreBooking`. Check that it only alters `bookings`. Verify: `migration:revert` then `migration:run` succeeds on `whitebank_lending_23`.
- [ ] 1.3 In `bookings.controller.ts`, add the five nullable fields to `BookingDto` and `toBookingDto` (design decision 9). Verify: typecheck passes.

## 2. Implementation

- [ ] 2.1 In `simulated-core-banking.ts`, implement `createLoanAccount` (throws `CoreUnavailable` for settlement account `SYN-ACCT-OUTAGE`) and `disburse`, with references from sha256 of the key (design decisions 2 and 3). Verify: lint and typecheck pass.
- [ ] 2.2 In `bookings.service.ts`, add `approve(staff, applicationId)` following design decisions 4, 5, 8 and 10: 404 as null, 409, 403, 200 replay, 422, core account, core disbursement, conditional `UPDATE … WHERE booked_at IS NULL RETURNING`, `LoanBooked` only when the update returned a row. Import `IntegrationHubModule` in `booking.module.ts`. Verify: lint, including module boundaries, passes.
- [ ] 2.3 In `bookings.controller.ts`, add `POST :applicationId/approval` with `@Roles('opssup')`, `ParseUUIDPipe({ errorHttpStatusCode: 404 })`, 201 or 200 via `res.status`, and documented 403, 404, 409, 422 and 503 responses. Verify: lint and typecheck pass.
- [ ] 2.4 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the approval route and the five `BookingDto` fields.
- [ ] 2.5 After `pnpm --filter @whitebank-lending/staff gen:api`, update `apps/staff/app/(shell)/booking/page.tsx` per design decision 11: `opssup` title and default selection, the Booking check card, the "Approve and book" server action with redirect and error codes, the alert banner, and the booked note. Verify: staff lint, typecheck and build pass.

## 3. Core scenarios (`apps/api/test/integration-hub-core-banking.e2e-spec.ts`)

Through `app.get(CoreBankingClient)` on the booted `AppModule`.

- [ ] 3.1 Add the e2e test `Creating a loan account is idempotent by key`. Verify: it passes.
- [ ] 3.2 Add the e2e test `Disbursing is idempotent by key`. Verify: it passes.
- [ ] 3.3 Add the e2e test `Simulated outage on account creation raises core unavailable`. Verify: it passes.

## 4. Booking scenarios (`apps/api/test/booking-core-booking.e2e-spec.ts`)

Set up like `booking-pre-booking-checklist.e2e-spec.ts`: random tenants (product, rule set, channel client), staff users with sessions, an F1 application submitted, accepted and signed as `SYN-F1-PRIME` through the channel API, and the booking submitted by an `ops` maker. Collect `LoanBooked` with a test subscriber; "no event" checks wait a short settle time. Spy on `CoreBankingClient` methods with `jest.spyOn` where a Scenario checks what core was asked. `afterAll` deletes the test tenants' rows.

- [ ] 4.1 Add the e2e test `Approving a pending booking books the loan in core and disburses`. Verify: it passes.
- [ ] 4.2 Add the e2e test `The maker approving their own booking gets 403`. Verify: it passes.
- [ ] 4.3 Add the e2e test `A non-supervisor ops user gets 403`. Verify: it passes.
- [ ] 4.4 Add the e2e test `Another tenant's booking returns 404`. Verify: it passes.
- [ ] 4.5 Add the e2e test `A second approval returns the same booking without booking again`. Verify: it passes.
- [ ] 4.6 Add the e2e test `Concurrent approvals book exactly once`. Verify: it passes five runs in a row.
- [ ] 4.7 Add the e2e test `Approving an unsubmitted application is refused`. Verify: it passes.
- [ ] 4.8 Add the e2e test `A checklist that fails at approval blocks booking` (set the application's `disbursement_account_ref` to `''` after submission). Verify: it passes.
- [ ] 4.9 Add the e2e test `A core outage leaves the booking in Pending checker`. Verify: it passes.

## 5. Staff scenarios (`apps/staff/e2e/booking-core-booking.spec.ts`)

- [ ] 5.1 Move `signedApplicant` from `booking-pre-booking-checklist.spec.ts` to `apps/staff/e2e/applicants.ts`, with an optional disbursement account (design decision 14). Verify: the existing booking Playwright tests still pass.
- [ ] 5.2 Add the Playwright test `Approving from the booking screen books the loan`: a signed applicant, submitted from the page as `Marco Bautista`, then approved as `Ella Reyes`. Verify: it passes twice in a row.
- [ ] 5.3 Add the Playwright test `A core outage shows an error and keeps the booking waiting` with disbursement account `SYN-ACCT-OUTAGE`. Verify: it passes twice in a row, and the other staff suites still pass after it.

## 6. Docs

- [ ] 6.1 In `docs/integration-hub.md` (Core banking section), describe `createLoanAccount` and `disburse` (idempotent by key, references derived from it) and the reserved settlement account `SYN-ACCT-OUTAGE` (design decision 15). Verify: `pnpm format:check` passes.

## 7. Integration check

- [ ] 7.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
