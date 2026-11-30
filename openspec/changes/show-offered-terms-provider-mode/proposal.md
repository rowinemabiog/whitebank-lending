# Proposal

## Why

Issue #80. After the F2 counter-offer is disbursed at ₱120,000 over 36 months, All applications and the case header still read "₱200,000 over 36 months". Both screens show the requested amount with no label, right next to a Next action card that says ₱120,000 (`LND-WF-006`). On a bureau-outage case, the Checks table shows the unavailable bureau row with no provider mode, while every other row says Simulated. `LND-IH-008` requires every simulated result to be labelled.

## What Changes

- Cases gain offered terms: `offeredAmount` and `offeredTenorMonths` on `GET /v1/cases` and `GET /v1/cases/{id}`. Both are null until an offer exists. They are set by an automated approval with terms, and by an approver's approval (the recommended terms, a counter-offer included). `amount` and `tenorMonths` stay the requested terms.
- A migration adds the two columns to `cases` and backfills them from existing offers.
- The All applications row and the case header show the offered terms once an offer exists:
  - when the offer differs from the request, the request appears as secondary text, e.g. "₱120,000 over 36 months · requested ₱200,000";
  - when the offer equals the request, no requested text appears;
  - before an offer, the screens show the request labelled "Requested".
- Each new decision records the configured provider mode for unavailable checks too. The case view returns that mode, and the Checks table badges the row (for example "Simulated · Unavailable (outage)"). Earlier decision records are immutable and keep no mode.

Out of scope:

- Showing the final outcome in the declined case's top banner ("Referred to human review").
- Changing the decision records written before this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-case-tracking`: cases carry their offered terms. The All applications row shows the offered terms with the request as secondary text, or the request labelled "Requested". Another tenant's events set no offered terms.
- `workflow-case-view`: an unavailable check carries its configured provider mode. The case header shows the offered terms or the labelled request. The case screen badges unavailable checks.

## Impact

- **`workflow` module:**
  - `Case` entity: two nullable columns, plus a migration with a backfill from `offers`.
  - `CasesService`: sets the offered terms on an approved `DecisionMade` with terms, and on an approver's approval.
  - `CaseDto`: two new fields.
- **`decisioning` module:** the pipeline stores `providerMode` on unavailable checks, and the `Checks` type gains an optional `providerMode` on the unavailable variant.
- **`integration-hub` module:** exports `configuredMode(category)`, which resolves a check category's `*_MODE` setting the same way its provider factory does.
- **Staff app:** `apps/staff/app/(shell)/apps/page.tsx` (Amount cell) and `apps/staff/app/(shell)/case/[id]/page.tsx` (header facts). The Checks table already badges any non-live mode.
- `apps/api/openapi.json` is regenerated.
- No new dependency.
