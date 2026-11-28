# Design

## Context

Workflow (`apps/api/src/workflow/cases.service.ts`) already moves a case `offer`/`documentation` → `booking` on `AgreementSigned` and `booking` → `pending_checker` on `BookingSubmitted`. Every fact the checklist needs is behind an exported service:

- `IntakeService.get(tenantId, id)`: `customerRef`, `disbursementAccountRef` (required at intake).
- `OffersService.get(tenantId, customerRef, applicationId)`: `acceptedAt`, `amount`, `tenorMonths`.
- `DocumentsService.listForApplication(tenantId, applicationId)`: `certificate` and each document's `verified`.
- `DecisionsService.findByApplication(tenantId, applicationId)`: `facts.kycOutcome` (`pass` | `fail` | null).
- `CasesService.stageOf` and `list`, with case display name, product name, amount and tenor.

No idempotency-key handling exists in the API yet. The established replay pattern is a natural unique key, `INSERT … ON CONFLICT DO NOTHING RETURNING id`, and 201 on create / 200 on replay (`documents/signature.controller.ts`, `self-service/offers.controller.ts`).

## Goals / Non-Goals

**Goals:** the ready list, the live four-item checklist, the maker's idempotent submission publishing `BookingSubmitted`, the read-only waiting-for-checker list, and the staff `booking` page.

**Non-Goals:** the checker's approval, core booking and disbursement (#23), straight-through booking, collateral items, booking exceptions.

## Decisions

1. **Maker-checker only in Wave 1.** Every booking goes through a maker's submission; straight-through booking is a future tenant setting. Why: F1 step 05 and the PRD maker-checker rule (`LND-WF-005`: bookings checked by a loan operations supervisor) both require it, and a tenant setting needs config versioning that doesn't exist yet.
2. **"Ready to book" is the case stage `booking`, read through a new exported `CasesService.inStage(tenantId, stage)`.** It returns the same `CaseView` rows as `list`, newest submission first. Why: the stage already follows `AgreementSigned`, so it stays the one source of truth; a booking subscriber on the at-most-once bus (ADR-0005) could lose the event and hide a case for good. The booking row is created only on submit.
3. **The checklist is computed on every read, from the exported services, never stored.** Items, rules and details are as in the spec table. Approvals complete = offer `acceptedAt` set. Documents signed = certificate present and every document `verified`. KYC passed = `facts.kycOutcome === 'pass'` from the decision record. Disbursement account present = `disbursementAccountRef` non-empty. Why: these are the facts each owning module already records; storing a copy would drift. Labels follow the prototype, except "KYC valid" → `KYC passed` and "Disbursement account verified" → `Disbursement account present`, which say what is actually checked.
4. **Disbursement account from the application field.** Intake already confirmed it against core when the borrower had a CIF. Why: a live core lookup at checklist time adds an outage path for no gain, and core booking in #23 validates the account anyway.
5. **Idempotency.** `POST /v1/bookings/{applicationId}` requires `Idempotency-Key` (1–64 chars, `[A-Za-z0-9_-]`, else 400), read with a header param pipe. `bookings` has `UNIQUE (tenant_id, application_id)`. Order of checks: unknown or other tenant's application → 404; existing booking → same key 200 with it, other key 409; checklist not ready → 422; insert `ON CONFLICT DO NOTHING RETURNING`. An empty return (a concurrent submit won) re-reads and applies the same-key/409 rule. `BookingSubmitted` is published only after a returned insert. Why: it follows the existing 201/200 replay pattern; one booking per application is the real invariant (`LND-BKG-004` retries never duplicate), and the key makes a retried request safe while a different key flags a real second submission.
6. **The staff page sends key `bk-<applicationId>`.** Why: a double click, a browser retry or two tabs all reuse the key and get 200, never a 409 or a second booking.
7. **422 lists failed labels in the existing `errors` field.** `new UnprocessableEntityException(failedLabels)` produces it through `problem-details.filter.ts` unchanged (ADR-0004 R2). Why: no filter change; a client reads details from the checklist route.
8. **Table `bookings`:** `id uuid`, `tenant_id uuid`, `application_id uuid`, `idempotency_key text` (with a `CHECK` on the pattern), `maker_user_id uuid`, `maker_name text`, `submitted_at timestamptz`, `UNIQUE (tenant_id, application_id)`. No status column: every row is "submitted", and #23 adds the statuses it needs. Why: the smallest table that stores what the maker did.
9. **Maker name from `StaffPrincipal.displayName`.** The `AuthGuard` already loads the staff user; it now also sets `displayName`. The booking stores `maker_name` so it shows without a cross-module user lookup. Why: one field on an existing object, versus a new exported platform service.
10. **Waiting for checker = cases in `pending_checker` that have a booking**, merged with their booking row in the booking service. Why: the case stage owns where the case is; the booking row owns who submitted it.
11. **Roles.** `@Roles('ops')` on the controller; `compliance` reads GETs through ADR-0006 R4 and gets 403 on POST. `opssup` users hold `ops` in the seed, so they see the page; separating maker from checker is #23's job.
12. **Ready table amount is the case amount.** For F1 it equals the accepted amount; it avoids a per-row offer lookup. The checklist shows the accepted terms.
13. **Staff page** (`app/(shell)/booking/page.tsx`, server component like `aml/page.tsx`): the selected application comes from `?application=<id>`, defaulting to the first ready case. It fetches ready, pending and the selected checklist in parallel. An inline `'use server'` action POSTs with key `bk-<id>`, treats 404/409/422 as no-ops (a stale page: the next render shows the current state), and calls `revalidatePath('/booking')`. A selected case that is already submitted shows the "Waiting for checker" note with maker and key instead of the button (prototype). No KPI tiles, no SLA column.
14. **The staff submit Scenario makes its own signed case.** `playwright.config.ts` exports the dev channel client values from `apps/api/.env.example` (tenant, id and placeholder secret, refused only in production) and passes them to the API web server as `CHANNEL_CLIENT_TENANT_ID`/`ID`/`SECRET`, so CI registers the client too (ADR-0007 R2; `apps/api/.env` is gitignored). The test imports them, gets a channel token, submits the F1 persona as `Synthetic Booking Applicant <timestamp>`, accepts and signs through the channel API, then submits from the page. Why: Playwright runs on the worktree's seeded database in alphabetical order, so submitting the seeded `Synthetic Applicant Eleven` would leave it in `pending_checker` for good, break the workflow and documents specs that expect it in Booking, and fail on the second run.
15. **Two moves for reuse.** `formatAmount` moves from `documents/templates.ts` to `common/money.ts`, because booking may not import documents' internals (ADR-0001 R2) and the checklist shows the accepted amount the same way the documents do. The case page's private `Card` moves to `components/card.tsx` so the booking page uses the same card. Neither changes behavior.
16. **The submit form shows only to `ops`.** `compliance` opens the page read-only (ADR-0006 R4), and a submit would get 403, so the page hides the form when the user lacks `ops`.
17. **No seed change.** `Synthetic Applicant Eleven` is already signed in `booking`, so it shows as ready. #23 seeds its own pending booking if it needs one.

## Rejected

- **Booking subscribes to `AgreementSigned` and stores a `ready` row** (the issue's wording): a lost event (ADR-0005 R1, at most once) would hide the case from the ready list forever, and it duplicates the case stage.
- **Live core accounts lookup for the disbursement account:** a new outage path, and #23's core booking validates the account anyway.
- **A server-generated key (no header):** retries from a different client would not be recognised as retries, and the issue asks for an idempotency key on the request.
- **A `failed: [{label, detail}]` extension on the 422 problem:** it needs a filter change (ADR-0004 R2 keeps the format in one place); labels in `errors` are enough.
- **Seeding a pending-checker booking now:** #23 owns the checker flow and its demo data.
- **A UI submit Scenario on the seeded Eleven, restored by the seed:** restoring would need workflow to move `pending_checker` back to `booking`, which no event allows.
- **No UI submit Scenario at all:** it leaves the page's server action with no automated test.

## Risks / Trade-offs

- [Each Playwright run leaves one extra open case `Synthetic Booking Applicant <timestamp>` in the worktree database] → the name does not start with `Synthetic Applicant`, which the workflow suites match seeded cases by, so no other test counts them; `wt.sh resetdb` clears them.
- [The checklist makes four service calls per read] → one case per read; the ready list never computes checklists.
- [The case stage and the booking row are written in different transactions (the stage moves on `BookingSubmitted`)] → a lost event leaves a booking whose case is still `booking`: it stays in the ready list and a resubmit with the page's key returns 200 with no new event. Accepted for Wave 1, the same at-most-once trade-off as every other subscriber.
