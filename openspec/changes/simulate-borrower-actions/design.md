# Design

## Context

- The borrower's three steps already exist as channel routes (`@Channel()`, client credentials plus `X-Customer-Ref`, ADR-0007), each a thin controller over one service method:
  - `POST /v1/applications/{id}/documents` → `StatementsService.upload(tenantId, customerRef, applicationId, files)` (`documents/statements.service.ts:50`). It checks the borrower, sniffs each file, requires an open request (409), analyses the files, then calls `CasesService.fulfilRequest`, which writes `<borrower> · Uploaded bank statements in the app` and the System analysis row in one transaction.
  - `POST /v1/applications/{id}/offer/acceptance` → `OffersService.accept(tenantId, customerRef, applicationId, { acknowledged, disclosureVersion, channel })` (`self-service/offers.service.ts:80`). It returns null with no offer and `created: false` when already accepted, and publishes `OfferAccepted`. Workflow's handler moves `offer` → `documentation` with `System · Offer accepted`. Documents generates the agreement and opens the envelope.
  - `POST /v1/applications/{id}/signature` → `DocumentsService.sign(tenantId, customerRef, applicationId)` (`documents/documents.service.ts:150`). It gives a 409 when the offer is not accepted, generates missing documents, returns `created: false` when already signed, and publishes `AgreementSigned`. Workflow moves the case to `booking` with `System · Agreement signed`.
- Module edges: `documents` imports `workflow`, `self-service` and `intake`, and `self-service` imports `workflow`. `workflow` imports neither of them. `documents/case-documents.controller.ts` already serves a `/cases/{id}/…` staff route from `documents`.
- Simulated sign-in's gate is `requireSimulatedIdentity()` in `platform/auth.controller.ts:82`: `IDENTITY_MODE === 'simulated' && NODE_ENV !== 'production'`. Staff Playwright boots the API with `IDENTITY_MODE: 'simulated'` and API e2e loads `.env.example`, which sets it.
- `Case.displayName` is the borrower's name and is already the actor of the channel upload's history row.
- The global `ValidationPipe` answers 400 and runs before any param pipe.
- Prototype `simCard` (`docs/prototype/whitebank-lending-prototype.html:1264`): a dashed `blue-100` border on `blue-050`, an uppercase `blue-700` heading "Borrower side · simulated", one sentence, and a small "Simulate borrower action" button. It sits after the actions card.
- The simulated statement analysis answers by persona (`applicantRef` = customer ref), so any PDF content works. `SYN-F2-THIN` gives salary credit 54,800.00.

## Goals / Non-Goals

**Goals:** one staff route that runs the three borrower steps through the channel services, the same gate as simulated sign-in, history entries labelled as simulated, `simulatedBorrowerAction` on case detail, the case-screen card, and F2 end to end through staff routes.

**Non-Goals:** borrower UI, real channel calls, other actions, one-click accept-and-sign, a production override flag, simulation from the booking screen, seeding a case mid-flow.

## Decisions

1. **The controller lives in `documents`.** `SimulatedBorrowerController`, `@Controller('cases')`, `@Roles('branch', 'officer', 'approver')`, route `POST :id/simulated-borrower-action`. Why: it needs `StatementsService`, `DocumentsService` (both `documents`) and `OffersService` (`self-service`). Only `documents` can reach all three without an import cycle (ADR-0001), and `CaseDocumentsController` already sets the precedent. The capability is therefore `documents-simulated-borrower` (grill).
2. **The gate is the sign-in gate, shared.** `platform/auth.ts` exports `simulatedIdentityEnabled(): boolean`. `requireSimulatedIdentity` uses it, and so do the new controller and case detail. When it is false the route throws `NotFoundException('Not found')` before reading the case or the action. Why: the grill chose the same gate (the challenge environment is not production). A 404 hides the feature rather than suggesting a permission problem, and the value is read per request, so tests can flip `process.env` as the sign-in tests do.
3. **Check order:**
   - role guard (403)
   - `ParseUUIDPipe` (400, like the other case routes)
   - gate (404)
   - the action: the DTO's `action` is `@IsString() @IsNotEmpty()`, and the handler compares it to `SIMULATED_ACTIONS`. Unknown → 422 `Unknown action <x>`. Missing or not a string → 400 from the global pipe.
   - the tenant's case through `CasesService.get` (404)
   - `simulatedActionFor(case) !== action` → 409 `<action> does not apply to a case in <stage>`
   - the channel service

   Why: the issue asks for 422 for an unknown action. The global pipe would turn an `@IsIn` failure into 400, so the membership check is explicit. Swagger still documents the enum.

4. **One applicability rule, in `workflow`.** `simulatedActionFor(c: { stage; documentRequest })` is exported from `workflow`: `review` with an open request → `upload-statements`, `offer` → `accept-offer`, `documentation` → `sign`, otherwise null. Case detail returns `simulatedBorrowerAction: simulatedIdentityEnabled() ? simulatedActionFor(c) : null`. Why: the screen and the route then agree by construction, and the field lets the API turn the card off (grill).
5. **Upload.** The controller reads the application (`IntakeService.get`) for its `customerRef` and calls `statements.upload(tenantId, customerRef, applicationId, SIMULATED_STATEMENTS, staff.displayName)`. `SIMULATED_STATEMENTS` is three buffers built in code: `statement-2026-08.pdf`, `-09`, `-10`, each `%PDF-1.4` plus a line saying it is a synthetic, simulated statement. `upload` gains an optional `simulatedBy?: string` and passes `borrowerAction` to `fulfilRequest`: `Uploaded bank statements · simulated by <name>`, or by default the current `Uploaded bank statements in the app`. Why: the same sniffing, analysis, transaction and request closing as the channel. The history row is written inside that transaction instead of as a second row (grill). Building the PDFs in code needs no Nest asset-copy config.
6. **Accept.** `offers.get(tenantId, customerRef, applicationId)`:
   - null → 409 `The offer is not ready yet`
   - otherwise `offers.accept` with `{ acknowledged: true, disclosureVersion: offer.disclosureVersion, channel }`, where `channel` is the case's channel when it is `mobile` or `web`, else `mobile`
   - `created: false` → 409 `The offer is already accepted`
   - on success, `cases.noteBorrower(tenantId, applicationId, 'Accepted the offer and acknowledged the disclosure statement · simulated by <name>')`

   Core outages (503) and unknown products (422) pass through. Why: the channel requires an explicit acknowledgement of the current version. The simulation is that acknowledgement, and the label says so. The channel can only be mobile or web (grill).

7. **Sign.** `documents.sign(tenantId, customerRef, applicationId)`:
   - null → 404 (the application vanished)
   - `created: false` → 409 `The documents are already signed`
   - on success, `noteBorrower(…, 'E-signed the loan documents · simulated by <name>')`

   The service's own 409 (offer not accepted) and 503 pass through.

8. **`CasesService.noteBorrower(tenantId, applicationId, action)`** reads the case and inserts one `CaseActivity` with actor `displayName`, the current stage as before and after, and `event_id` null. Why: the channel paths for accept and sign write no borrower row, so the simulated path adds one labelled row (grill). It runs after the service call, outside any transaction (no service reads inside transactions). If the event's System row lands first, the order is still correct by time.
9. **204 No Content** on success (`@HttpCode(204)`). Why: the staff page only reloads the case (grill).
10. **Text constant.** `simulatedBy = (text, staff) => \`${text} · simulated by ${staff.displayName}\``lives in the controller. Only the upload text crosses into`documents`' service.
11. **Staff card.** `components/simulated-borrower-card.tsx`, a client component with `useActionState(simulateBorrower, null)`, rendered in the right column after `NextAction` when `c.simulatedBorrowerAction` is set and the user holds branch, officer or approver:
    - Container: `rounded-md border-[1.5px] border-dashed border-blue-100 bg-blue-050 px-3.5 py-3`.
    - Heading `h2`: "Borrower side · simulated", 11px bold uppercase `tracking-[.1em] text-blue-700`.
    - The sentence for the action (prototype copy, without "and e-signs" on accept):
      - upload: "The borrower uploads the requested bank statements in the WhiteBank app."
      - accept: "The borrower reviews the disclosure statement and accepts the offer."
      - sign: "The borrower e-signs the loan agreement, disclosure statement and promissory note."
    - A small primary button "Simulate borrower action", disabled while pending.
    - A `role="alert"` line holds the error.

    The server action `simulateBorrower` in `case/[id]/actions.ts` posts `{ action }`:
    - ok → `revalidatePath` + `redirect` to the case
    - 404, 409 or 422 → the problem's detail (or "This action no longer applies.")
    - anything else → throw

    Why: it mirrors `RequestDocumentsDialog` and `requestDocuments`.

12. **Tests.**
    - API e2e in `apps/api/test/documents-simulated-borrower.e2e-spec.ts`, using `statementWorld()` (tenants, officer sessions, `SYN-F2-THIN` referral and request). Approver, compliance, ops and opssup users are inserted the way `workflow-credit-approval.e2e-spec.ts` does it. The F1 path for accept and sign submits `SYN-F1-PRIME` and waits for `offer`. The production and identity Scenarios set `process.env` and restore it in `finally`.
    - Staff Playwright in `apps/staff/e2e/documents-simulated-borrower.spec.ts`, using `referredApplication` and `requestedStatements`, plus a new `offeredApplicant(request)` helper (`SYN-F1-PRIME` submitted, polled until the channel offer returns 200).

## Rejected

- **Controller in `workflow`.** `workflow` → `documents`/`self-service` is a cycle. Raising events instead would split one staff click into async hops with no error to return.
- **A separate flag that works under `NODE_ENV=production`.** The demo environment is not production, and simulation in production would break `LND-IH-008`'s intent and ADR-0006 R1's environment rule.
- **Accept also signs (prototype `sim-accept`).** The channel has two borrower acts with document generation between them, and the issue's acceptance lists two steps.
- **A separate staff-actor history row.** It leaves the channel's untrue "in the app" text on the upload and doubles the rows. The suffix on the borrower row carries both facts in one line.
- **A `simulated_by` column on `case_activity`.** It needs a migration and UI work for a demo aid. The text label satisfies `LND-IH-008`.
- **A status endpoint for the feature flag.** It means a second request per page and leaves the applicability rule duplicated in the staff app.
- **Always channel `mobile`.** It would mislabel web cases.
- **200 with the channel's body.** Nothing reads it.
- **Fixture PDF files on disk.** They need asset copying in the Nest build for no gain over building three buffers in code.

## Risks / Trade-offs

- **`OfferAccepted` moves the case asynchronously** (`setImmediate` plus a transaction). The page reloaded right after accepting can, rarely, still show `offer` and the accept card. Pressing it again gets a 409, shown as "The offer is already accepted", and the next reload shows the sign card. Accepted for a demo aid. The Playwright test reloads until the signing text appears.
- **Staff act as the borrower.** This is limited to non-production simulated identity, labelled in the history with the staff member's name, and refused to compliance.
