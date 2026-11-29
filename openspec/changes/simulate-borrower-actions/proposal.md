# Proposal

## Why

F1 and F2 each have borrower steps: F2 04 (upload statements) and 08 (accept the counter-offer and sign), and F1 04 (accept and e-sign). The borrower apps are not in this repo. Today a demo has to leave the staff app and call the channel endpoints through Swagger with channel credentials and an `X-Customer-Ref`. This change, issue #63, lets staff play the borrower's part from the case screen, outside production only. That keeps the demo inside the unified case view (`LND-WF-006`), and every simulated step is labelled as simulated (`LND-IH-008`).

## What Changes

- **`POST /v1/cases/{id}/simulated-borrower-action`** (`@Roles('branch', 'officer', 'approver')`), body `{ "action": "upload-statements" | "accept-offer" | "sign" }`, answers 204. Each action calls the same service as the channel endpoint, as the case's borrower, so the borrower rules, events and stage moves are identical:
  - `upload-statements` → `StatementsService.upload` with three bundled synthetic PDF statements. It applies to a case in `review` with an open request.
  - `accept-offer` → `OffersService.accept` with the disclosure acknowledged, the offer's current disclosure version, and the case's channel (`mobile` when the case came from neither `mobile` nor `web`). It applies to a case in `offer`.
  - `sign` → `DocumentsService.sign`. It applies to a case in `documentation`.
  - Errors: 404 when the feature is off or the tenant has no such case; 409 when the action doesn't apply to the case's state (including an offer not created yet, or one already accepted or signed); 422 for an unknown action. The channel services' 503s pass through.
- **Gate.** Available only when `IDENTITY_MODE=simulated` and `NODE_ENV` is not `production`, the same check as simulated sign-in (ADR-0006 R1). Otherwise the endpoint answers 404.
- **History.** Each simulated step adds a case-history row with the borrower as actor, whose text ends with `· simulated by <staff name>`:
  - `Uploaded bank statements · simulated by …`, replacing the channel's `Uploaded bank statements in the app` text for that upload
  - `Accepted the offer and acknowledged the disclosure statement · simulated by …`
  - `E-signed the loan documents · simulated by …`

  The System rows (analysis, `Offer accepted`, `Agreement signed`) are unchanged.

- **Case detail.** `GET /v1/cases/{id}` gains `simulatedBorrowerAction`: `upload-statements`, `accept-offer`, `sign`, or null. It is null when the feature is off or no action applies.
- **Case screen.** A "Borrower side · simulated" card with the prototype's dashed style and copy, and a "Simulate borrower action" button. It shows only when `simulatedBorrowerAction` is set and the user holds branch, officer or approver. A refusal shows inline in the card.

## Capabilities

### New Capabilities

- `documents-simulated-borrower`: the simulated-borrower endpoint and its gate, roles, tenant scope and errors, the history labelling, the `simulatedBorrowerAction` field, the case-screen card, and F2 run end to end through the staff API.

### Modified Capabilities

None. The channel endpoints, their rules and their history entries are unchanged.

## Impact

- **Nest modules:**
  - `documents`: new `SimulatedBorrowerController`. It lives here because it calls `StatementsService`, `DocumentsService` and `OffersService`, and `documents` already imports `workflow` and `self-service`. Putting it in `workflow` would create an import cycle (ADR-0001). `StatementsService.upload` takes an optional simulating staff name.
  - `workflow`: `CasesService.fulfilRequest` takes an optional borrower action text, plus a new `noteBorrower` method for the accept and sign rows. The case detail DTO gains `simulatedBorrowerAction`.
  - `platform`: exports `simulatedIdentityEnabled()`, which the sign-in check now uses too.
  - `self-service`, `intake`: no change.
- **Database:** none.
- **API contract:** one new route, and one new field on `CaseDetailDto`.
- **Staff app:** a card and a server action on `app/(shell)/case/[id]`.
- **Dependencies:** none.

## Out of scope

- Borrower UI, real channel calls, and any action other than these three.
- Accept-and-sign in one click (the prototype's `sim-accept`). Here they stay two steps.
- A separate flag that enables simulation under `NODE_ENV=production`.
- Ops simulating from the booking screen.
