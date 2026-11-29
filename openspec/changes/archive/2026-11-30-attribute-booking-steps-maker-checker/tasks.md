# Tasks

## 1. Contracts

- [x] 1.1 In `apps/api/src/common/events.ts` add `makerName: string` to `BookingSubmitted` and `checkerName: string` to `LoanBooked` (design Decision 1). Verify: `pnpm --filter @whitebank-lending/api typecheck` fails only at the publishers and the tests that publish these events, which 2.x and 4.x fix.
- [x] 1.2 In `bookings.controller.ts` add `displayName` to `ChecklistDto` and `tenorMonths` to `PendingBookingDto`. Verify: typecheck.
- [x] 1.3 Add `OffersService.acceptedTerms(tenantId, applicationIds)`: one query for accepted offers (`accepted_at IS NOT NULL`), returning `Map<applicationId, { amount, tenorMonths }>`, and an empty map without querying when there are no ids (design Decision 4). Verify: typecheck. Covered by the 3.x e2e tests.

## 2. Workflow

- [x] 2.1 `CasesService.move()` takes an optional actor that defaults to `'System'`; the `BookingSubmitted` subscription passes `e.payload.makerName` and the `LoanBooked` subscription passes `e.payload.checkerName` (design Decision 2). Verify: 2.2.
- [x] 2.2 Add `Booking steps name the maker and the checker` to `apps/api/test/workflow-case-tracking.e2e-spec.ts`, and pass the new payload names everywhere that file publishes the two events. Verify: the file passes.

## 3. Booking API

- [x] 3.1 `BookingsService.submit` publishes `makerName: booking.makerName`, and `approve` publishes `checkerName: booked.checkerName!`. Verify: 3.4.
- [x] 3.2 `BookingsService.ready` and `.pending` attach the accepted terms from `acceptedTerms`, falling back to the case's `amount` and `tenorMonths` (design Decision 5). The controller maps them, and `pending` stops taking `amount` from the case. Verify: 3.5.
- [x] 3.3 The checklist returns `displayName` from the application's full name. Verify: 3.4.
- [x] 3.4 In `apps/api/test/booking-pre-booking-checklist.e2e-spec.ts` update `A signed case passes every checklist item` (display name) and `Submitting a ready case moves it to Pending checker` (payload has `makerName: 'Synthetic Maker'`). Add `The booked event names the checker` to `apps/api/test/booking-core-booking.e2e-spec.ts`. Verify: both files pass.
- [x] 3.5 Add `A ready case shows its accepted counter-offer's terms` and `A waiting booking shows its accepted counter-offer's terms` to `apps/api/test/booking-pre-booking-checklist.e2e-spec.ts`: after signing, set the offer row to 120000.00 / 36 months (design Decision 9), then assert amount `"120000.00"` and tenor 36 on the ready and pending lists. Verify: the file passes.
- [x] 3.6 Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the diff shows only `ChecklistDto.displayName` and `PendingBookingDto.tenorMonths`.

## 4. Other publishers in tests

- [x] 4.1 Pass `makerName` and `checkerName` where `apps/api/test/self-service-application-status.e2e-spec.ts` publishes the two events. Verify: `pnpm --filter @whitebank-lending/api typecheck` passes and that file passes.

## 5. Staff app

- [x] 5.1 In `apps/staff/app/(shell)/booking/page.tsx`, title the card with `checklist.data.displayName` and drop the list lookup (design Decision 7). Verify: 5.2.
- [x] 5.2 Add `The booked card is titled with the applicant's name` to `apps/staff/e2e/booking-core-booking.spec.ts` (approve as Ella Reyes, reload, expect the region `Pre-booking checklist · <name>` to show `Booked in core`). Verify: the file passes, along with the existing booking specs.

## 6. Docs and checks

- [x] 6.1 Grep `docs/` for `BookingSubmitted`, `LoanBooked` and booking list amounts, and update any stale description. Verify: grep shows nothing stale.
- [x] 6.2 Run `pnpm format:check`, `pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: all pass.

## Workflow follow-up

- At archive, reword the Purpose of `openspec/specs/workflow-case-tracking/spec.md` from "with a System activity entry for each transition" to "with an activity entry for each transition" (design Decision 3).
