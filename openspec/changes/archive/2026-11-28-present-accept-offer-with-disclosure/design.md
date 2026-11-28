# Design

## Context

Decisioning (#18) publishes `DecisionMade` once per application. On approval it carries `recommendedTerms`: the score's amount and tenor at the pinned product version's rate for the grade (`decision-pipeline.service.ts`). The decision record does not store these terms, so the event is the only source. Intake's `IntakeService.get(tenantId, id)` returns the application's product code and version and `customerRef`, which is also the applicant reference decisioning uses. `ProductsService.getVersion` gives the fee and core product code. `CoreBankingClient.quote(coreProductCode, principal, tenor, rate)` returns installment, total interest, total repayable, EIR and the provider mode, or throws `CoreUnavailable` (503) or `CoreProductNotFound` (422). Workflow already moves a case from `offer` to `documentation` on `OfferAccepted`, whose payload is `{ applicationId, offerId, acceptedTerms: LoanTerms }`. Channel routes use `@Channel()` and read `{ tenantId, customerRef }` from `@CurrentChannel()` (ADR-0007). Requirements are in `specs/self-service-offer-acceptance/spec.md`.

## Goals / Non-Goals

**Goals:**

- Every approval with recommended terms becomes exactly one offer whose figures come from core, so F1 step 04 can show and accept them.
- An approval is never lost because core was down when the offer was made.

**Non-Goals:** counter-offers, expiry, rejection, the schedule, the disclosure document, a fee-inclusive EIR, net proceeds, staff views (see the proposal's "Out of scope").

## Decisions

Grill answers (#20), each with its reason:

1. **Rate source:** the offer uses `DecisionMade.recommendedTerms` as sent. The pipeline already prices from the product grid by grade (the issue's open question). Self-service does not re-price.
2. **Core outage:** the subscriber stores the offer's terms (amount, tenor, rate, product code and version, core product code, fee, customer reference) first, then quotes core. If the quote throws, the figure columns stay null, and the error goes to the bus's logger as the subscriber's failure (event id and error name only, ADR-0005 R3). `GET` and acceptance call `ensureQuoted(offer)`: when figures are null, they quote again and fill them with a conditional update (`WHERE provider_mode IS NULL`, which `CHK_offers_figures` ties to every figure), then go on. `CoreUnavailable` passes through as a 503 problem, and acceptance is never recorded without figures. Rejected: storing nothing on failure, which would leave an approved borrower with a 404 for good.
3. **EIR and fee:** the offer shows core's EIR as is, and the fee separately. Total cost of credit = total interest + fee, computed at read time with `Decimal`. Total repayable is core's figure (principal + interest). No net proceeds. A follow-up issue asks for a core quote that takes the fee and returns an EIR that includes it. Rejected: extending the core quote contract now, which would change `integration-hub-core-banking` beyond this issue.
4. **No schedule in the response.** The schedule belongs in the disclosure document and e-signature work (`LND-DOC-004`). Rejected: asking core for a new quote on every `GET`, which costs a core call per read for data nothing needs yet.
5. **Disclosure version:** a constant `DISCLOSURE_VERSION = 'TIL-PH-2026.1'` in the self-service module, stored on each offer when it is created, so a later version never changes what an earlier borrower saw. The acceptance must send it back. A mismatch gets 422 (`UnprocessableEntityException`).
6. **Acceptance contract:** the body is `{ acknowledged?: boolean, disclosureVersion: string, channel: 'mobile' | 'web' }`.
   - `acknowledged` is `@IsOptional() @IsBoolean()`, and the service refuses anything but `true` with 422, so a missing field is 422 too, as the issue asks. A non-boolean is 400 (validation). `disclosureVersion` uses the consent `termsVersion` pattern. `channel` is `@IsIn(['mobile','web'])`.
   - The first acceptance is a conditional `UPDATE offers SET accepted_at = now(), acceptance_channel, accepted_disclosure_version WHERE id = :id AND tenant_id = :t AND accepted_at IS NULL RETURNING *`. One row back → 201 and publish `OfferAccepted` after the update commits (ADR-0005 R2). No row → read the offer and return 200 with the stored acceptance. Two concurrent accepts therefore publish once.
   - The repeat check comes after the version and acknowledgment checks, so a malformed repeat still gets 422. It comes before nothing else: an accepted offer always has figures.
   - The controller sets the status with `@Res({ passthrough: true })`, as intake does for `Location`.
7. **Offer response shape:**
   - `id`, `applicationId`, `status` (`pending` | `accepted`), `providerMode`
   - `amount`, `tenorMonths`, `annualRate`
   - `installment`, `totalInterest`, `fee`, `totalCostOfCredit`, `totalRepayable`, `eir`
   - `disclosureVersion`, `offeredAt`
   - `acceptance`: `{ acceptedAt, channel, disclosureVersion }` or null

   Amounts use `formatMoney`. The rate and EIR keep their precision with at least 2 decimals, as products does (`formatRateKeepingPrecision`, copied locally rather than exported from products' controller). `providerMode` is `simulated` | `sandbox` | `live`, the LND-IH-008 label.

8. **ADR-0003 R1** gets one sentence: an offer stores the quote's summary figures (installment, total interest, total repayable, EIR) as a snapshot of what was disclosed. It is not a system of record, and the schedule is never stored. Add the "Amended 2026-11-28 (#20)" status line, as ADR-0007 has.
9. **Ownership** follows `GET /v1/applications/{id}`: the offer row stores `customer_ref`, and every lookup filters by `tenant_id`, `application_id` and `customer_ref`. Any miss is 404 with no detail of which one. A non-UUID id is 404 (`ParseUUIDPipe` with `errorHttpStatusCode: 404`).

### Subscriber

`OffersService` subscribes to `DecisionMade` as `self-service.offers`. It ignores the event unless `outcome === 'approved'` and `recommendedTerms` is set. Then:

1. Load the application with `IntakeService.get(tenantId, applicationId)`. If it is missing, return (synthetic events in other suites).
2. Load the pinned product version. If it is missing, return.
3. `INSERT … ON CONFLICT (tenant_id, application_id) DO NOTHING RETURNING id`. No row → return. This is the "one offer per application" requirement.
4. `ensureQuoted`.

In-flight runs are tracked and awaited in `beforeApplicationShutdown`, as decisioning does, so `app.close()` never closes the connection under a running subscriber.

### Table `offers`

| column                                                             | type                      | notes                                |
| ------------------------------------------------------------------ | ------------------------- | ------------------------------------ |
| `id`                                                               | uuid pk                   |                                      |
| `tenant_id`                                                        | uuid                      | ADR-0002                             |
| `application_id`                                                   | uuid                      | `UNIQUE (tenant_id, application_id)` |
| `customer_ref`                                                     | text                      |                                      |
| `product_code`, `product_version`                                  | text, int                 |                                      |
| `core_product_code`                                                | text                      | fixed when the offer is made         |
| `amount`, `fee`                                                    | numeric(18,2)             |                                      |
| `tenor_months`                                                     | int                       | ≥ 1                                  |
| `annual_rate`                                                      | numeric(9,6)              | as `loan_product_rates`              |
| `provider_mode`                                                    | text null                 | check `simulated`/`sandbox`/`live`   |
| `installment`, `total_interest`, `total_repayable`                 | numeric(18,2) null        |                                      |
| `eir`                                                              | numeric(9,2) null         |                                      |
| `disclosure_version`                                               | text                      |                                      |
| `offered_at`                                                       | timestamptz default now() |                                      |
| `accepted_at`, `acceptance_channel`, `accepted_disclosure_version` | timestamptz/text null     | channel check `mobile`/`web`         |

Checks:

- the five figure columns are all null or all set;
- the three acceptance columns are all null or all set;
- acceptance needs figures (`accepted_at IS NULL OR installment IS NOT NULL`).

No foreign key to `applications`, as `decision_records` has none: modules own their tables (ADR-0001).

## Rejected

- **The AI's recommended pricing as the rate:** the product grid by grade is the policy. The pipeline already applies it.
- **Store nothing when core fails:** the approved borrower would get a 404 for good.
- **Extend the core quote with a fee now:** it changes `integration-hub-core-banking`, which is outside #20. ADR-0003 wants that gap closed in core.
- **Return the schedule by asking core for a new quote on every `GET`:** it costs a core call per read for something only the disclosure document (`LND-DOC-004`) needs.
- **A client-chosen disclosure version, like consent `termsVersion`:** the server must know which disclosure was shown, so it sets the version and checks that the acceptance echoes it.
- **201 on a repeat acceptance, or a 409:** the issue asks that a repeat changes nothing. 200 with the stored acceptance lets an app retry safely.

## Risks / Trade-offs

- [A lost `DecisionMade` (ADR-0005 at-most-once) leaves an approval without an offer, and the decision record can't rebuild the terms] → The risk ADR-0005 already accepts. An outbox or sweeper is its upgrade path.
- [The EIR leaves out the fee, so it understates cost under Philippine Truth in Lending] → The fee and total cost of credit are shown separately. A follow-up issue asks for a fee-inclusive core quote, and the PR lists it as a spec gap.
- [A core product that core does not know (`CoreProductNotFound`) leaves an offer without figures, and every read returns 422] → A configuration error, which shows up on the first read. Products are validated against core elsewhere.

## Migration Plan

One additive migration (`CreateOffers`). Rollback drops the table. No seed change: the seeded cases have no offers, and F1 creates one through the flow.
