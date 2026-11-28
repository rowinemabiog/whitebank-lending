# Tasks

## 1. Schema and contracts

- [ ] 1.1 Create `apps/api/src/booking/booking.entity.ts` with `Booking` per design decision 8: `tenant_id`, `UNIQUE (tenant_id, application_id)`, a `@Check` on the idempotency key pattern. Verify: typecheck passes.
- [ ] 1.2 Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/CreateBookings`. Check that it creates only `bookings` with its constraints. Verify: `migration:revert` followed by `migration:run` succeeds on `whitebank_lending_22`.
- [ ] 1.3 Create the DTOs in `apps/api/src/booking/bookings.controller.ts`: `BookingDto`, `ReadyCaseDto`, `PendingBookingDto`, `ChecklistItemDto`, `ChecklistDto`, each with explicit `@nestjs/swagger` decorators (ADR-0004 R3). Verify: typecheck passes.

## 2. Implementation

- [ ] 2.1 In `platform/auth.ts`, add `displayName` to `StaffPrincipal` and set it in the `AuthGuard` from the loaded staff user (design decision 9). Verify: typecheck and the platform suites pass.
- [ ] 2.2 In `workflow/cases.service.ts`, add the exported `inStage(tenantId, stage)` returning `CaseView[]`, newest submission first, reusing `productName` (design decision 2). Verify: typecheck passes.
- [ ] 2.3 Create `apps/api/src/booking/bookings.service.ts`: `ready()`, `pending()` (design decision 10), `checklist()` (design decision 3; returns null for an unknown or other tenant's application), and `submit()` per design decision 5, publishing `BookingSubmitted` only after a returned insert. Verify: lint and typecheck pass.
- [ ] 2.4 In `bookings.controller.ts` (`@Roles('ops')`, `@Controller('bookings')`), add `GET ready`, `GET pending`, `GET :applicationId/checklist` and `POST :applicationId`. The POST takes the `Idempotency-Key` header (400 when missing or malformed) and returns 201 or 200 via `res.status`; 404, 409 and 422 are documented. Use `ParseUUIDPipe({ errorHttpStatusCode: 404 })`. Verify: lint and typecheck pass.
- [ ] 2.5 Create `booking.module.ts` and `index.ts` (exporting `BookingModule`), importing `IntakeModule`, `SelfServiceModule`, `DocumentsModule`, `DecisioningModule` and `WorkflowModule`, and register it in `app.module.ts`. Verify: lint, including module boundaries, passes.
- [ ] 2.6 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the four routes and their schemas.
- [ ] 2.7 After `pnpm --filter @whitebank-lending/staff gen:api`, create `apps/staff/app/(shell)/booking/page.tsx` and `loading.tsx` per design decisions 6 and 13. Verify: staff lint, typecheck and build pass.

## 3. API scenarios (`apps/api/test/booking-pre-booking-checklist.e2e-spec.ts`)

Boot `AppModule` with `configureApp`. Tests needing a fresh application create random tenants as `documents-loan-agreement.e2e-spec.ts` does (product, rule set, channel client), plus a staff user with role `ops` and display name `Synthetic Maker` and a session for it. They submit, accept and (where signed) sign as `SYN-F1-PRIME` through the channel API, and wait for the case stage. They collect `BookingSubmitted` with their own subscriber; "no event" checks wait a short settle time. Seed-based tests run `seedDemoData` and sign in as the seeded users. `afterAll` deletes the test tenants' `bookings` rows with the rest.

- [ ] 3.1 Add the e2e test `A signed case appears as ready to book`. Verify: it passes.
- [ ] 3.2 Add the e2e test `A signed case passes every checklist item`. Verify: it passes.
- [ ] 3.3 Add the e2e test `An unsigned case fails Documents signed`. Verify: it passes.
- [ ] 3.4 Add the e2e test `Submitting a ready case moves it to Pending checker`. Verify: it passes.
- [ ] 3.5 Add the e2e test `Resubmitting with the same key returns the same booking`. Verify: it passes.
- [ ] 3.6 Add the e2e test `A different key after submission is refused`. Verify: it passes.
- [ ] 3.7 Add the e2e test `Submitting without an idempotency key is refused`. Verify: it passes.
- [ ] 3.8 Add the e2e test `Submitting an unsigned case returns 422 listing the failed items`. Verify: it passes.
- [ ] 3.9 Add the e2e test `The waiting-for-checker list shows maker and key`. Verify: it passes.
- [ ] 3.10 Add the e2e test `A non-ops role gets 403`. Verify: it passes.
- [ ] 3.11 Add the e2e test `Another tenant's application returns 404`. Verify: it passes.

## 4. Staff scenarios (`apps/staff/e2e/booking-pre-booking-checklist.spec.ts`)

- [ ] 4.1 Add the Playwright test `Booking screen shows a ready case with its passing checklist`. Verify: it passes against the seeded API.
- [ ] 4.2 In `apps/staff/playwright.config.ts`, export the dev channel client values from `apps/api/.env.example` and add `CHANNEL_CLIENT_TENANT_ID`, `CHANNEL_CLIENT_ID` and `CHANNEL_CLIENT_SECRET` to the API web server's `env` (design decision 14). Verify: with `apps/api/.env` moved aside, the Playwright API server starts and `/v1/oauth/token` issues a token.
- [ ] 4.3 Add the Playwright test `Submitting from the booking screen moves the case to Waiting for checker` per design decision 14: a channel token from `/v1/oauth/token` with the values exported by `playwright.config.ts`, submit, poll the offer, accept, sign, poll the case to `booking`, then submit from the page as `Marco Bautista`. Verify: it passes twice in a row, and the other staff suites still pass after it.

## 5. Integration check

- [ ] 5.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
