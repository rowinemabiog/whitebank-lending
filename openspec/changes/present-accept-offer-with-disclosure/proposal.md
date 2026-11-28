# Proposal

## Why

F1 step 04 has the borrower review the disclosure and accept the offer, but nothing turns an approval into an offer yet. Decisioning (#18) publishes `DecisionMade` with recommended terms, and workflow already moves a case to `documentation` on `OfferAccepted`, yet no module publishes that event. This change, issue #20, creates the `self-service` module. It delivers `LND-SS-002` (offer review and acceptance) and the figures and acknowledgment parts of `LND-CMP-002` (a disclosure built from the approved terms and acknowledged before signing).

## What Changes

- **New `self-service` module** (ADR-0001). On `DecisionMade` with outcome `approved` and recommended terms, it stores one offer for the application. The offer takes those terms exactly as sent: the score's amount and tenor at the product grid's rate for the grade. It adds the pinned product version's fee and core product code, and the core quote's installment, total interest, total repayable and EIR, labelled with the provider mode.
- **Core outage keeps the approval.** When the quote fails, the offer is still stored with its terms and no figures. Reading or accepting it retries the quote, and returns 503 while core stays unavailable.
- **`GET /v1/applications/{id}/offer`** (`@Channel()`): the offer for the calling borrower's own application, with its terms, the disclosure figures (installment, total interest, fee, total cost of credit = interest + fee, total repayable, EIR), the provider mode, the disclosure version, its status (`pending` or `accepted`) and the acceptance. Referred, declined, unknown, another borrower's and another tenant's applications get 404.
- **`POST /v1/applications/{id}/offer/acceptance`** (`@Channel()`): records that the borrower acknowledged the disclosure (version, time, channel) and publishes `OfferAccepted`. If `acknowledged` is anything but `true`, or the disclosure version is not the offer's, the response is 422. A repeat returns the first acceptance with 200 and changes and publishes nothing.
- **ADR-0003 R1 amendment:** a stored offer keeps the quote's summary figures as a snapshot of what was disclosed. It is not a system of record, and the schedule is never stored.

## Capabilities

### New Capabilities

- `self-service-offer-acceptance`: the offer created from an approval with core-quoted disclosure figures, the borrower's read of it, and the acknowledged, idempotent acceptance that publishes `OfferAccepted`.

### Modified Capabilities

None.

## Impact

- **Nest modules:** new `self-service` (`apps/api/src/self-service/`), imported by `app.module.ts`. Each of these is imported through its `index.ts`:
  - `intake`: `IntakeService.get`, for the application's product version and customer reference;
  - `products`: `ProductsService.getVersion`, for the fee and core product code;
  - `integration-hub`: `CoreBankingClient.quote` and `CoreUnavailable`;
  - `platform`: `@Channel()` and `@CurrentChannel()`.
- **Shared code:** none. `OfferAccepted` already exists in `common/events.ts` and keeps its payload.
- **Database:** one new `offers` table with `tenant_id`, in one migration.
- **API contract:** two new channel routes in `openapi.json`.
- **Staff app:** no code change. The All applications screen shows `documentation` after acceptance, because workflow already reacts to `OfferAccepted`.
- **Docs:** `docs/adr/0003-core-boundary-and-money.md` (R1 amendment).
- **Dependencies:** none.

## Out of scope

- Counter-offers (`LND-WF-009`), offer expiry (`LND-WF-012`) and borrower rejection.
- The repayment schedule in the offer response, and the disclosure document itself (`LND-DOC-004`). `LND-CMP-002` stays partial until then.
- An EIR that includes the fee. The core quote takes no fee, so the offer shows core's EIR and lists the fee separately. A follow-up issue asks for a core quote that includes fees (ADR-0003: core API gaps are closed in core).
- Net proceeds, which depend on how booking deducts the fee.
- Staff views of the offer.
