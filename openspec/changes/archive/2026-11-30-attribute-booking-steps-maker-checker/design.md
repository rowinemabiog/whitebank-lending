# Design

## Context

- `CasesService.move()` (`apps/api/src/workflow/cases.service.ts`) writes every event-driven transition with `actor: 'System'`. The booking payloads (`BookingSubmitted`, `LoanBooked` in `apps/api/src/common/events.ts`) carry no staff user, although `BookingsService` already knows them (`booking.makerName`, `checkerName`).
- `BookingsController.ready` and `.pending` map `amount` from the case, which holds the requested terms set at `ApplicationSubmitted`. The accepted terms live on the self-service `Offer` row (`amount`, `tenorMonths`, `acceptedAt`), and the checklist, core booking and `GET /v1/bookings/{id}` already read them.
- The staff `booking` page looks up the card name in the ready and pending lists. A booked case is in neither, so it falls back to the application id.

## Goals / Non-Goals

**Goals:** the case history names the maker and the checker for the two booking steps; the booking lists, the checklist, core and the schedule all use the same accepted terms; a booked card is titled with the applicant's name.

**Non-Goals:** the case page header (keeps showing the requested terms); a tenor column on the booking tables; attributing any other event-driven transition.

## Decisions

1. **Payload fields `makerName` on `BookingSubmitted`, `checkerName` on `LoanBooked`, both required.** Why: ADR-0005 R5 allows addition, and R4 allows personal data in payloads. `ApplicationSubmitted.assistedByName` is the precedent for a staff name in a payload. Booking is the only publisher, so a required field costs nothing. The names match the `Booking` entity and DTO fields.
2. **`move()` takes an optional actor that defaults to `System`; only the two booking subscriptions pass one.** Why: this is the smallest change that leaves every other transition as it is (the spec says they stay `System`).
3. **Spec: a new workflow-case-tracking requirement instead of rewording LND-WF-011.** Why: this follows the staff-assisted creation requirement, which overrides `System` the same way. The capability's Purpose line ("a System activity entry for each transition") is reworded in the main spec at archive. For the same reason, `booking-core-booking` gets two ADDED requirements (the checker on `LoanBooked`, and the card title) rather than MODIFIED ones, because its approval and screen requirements are already at the 500-character limit.
4. **Accepted terms come from a new exported `OffersService.acceptedTerms(tenantId, applicationIds)`, which runs one query and returns a map from application id to `{ amount, tenorMonths }`.** Why: booking may read offers only through self-service's exported service (ADR-0001 R2). `OffersService.get` needs the customer ref and runs one query per row; one `IN` query covers a whole list.
5. **Fall back to the case's requested terms when there is no accepted offer.** Why (grill): the list never breaks or drops a row, and the checklist already flags `No accepted offer`. In practice a case in `booking` or `pending_checker` always has an accepted offer.
6. **`PendingBookingDto` gains `tenorMonths`. The screen tables keep one Amount column.** Why (grill): the issue's acceptance compares amount and tenor on the API, and the prototype's tables show only the amount (`peso(x.offer.amount)`).
7. **`ChecklistDto` gains `displayName` (the application's full name), and the page titles its card from it.** Why: the checklist is fetched for every selected case, booked or not, so the title never depends on list membership.
8. **The case page header keeps the requested amount.** Why (grill): `CaseDto.amount` is documented as the requested amount, and a booked case's Next action card already shows the disbursed amount.
9. **Tests.** The workflow Scenario publishes the two events on the bus (the capability-level contract). The booking Scenarios reuse the existing F1 fixtures. For the counter-offer Scenarios, the test sets the offer row to 120000.00 / 36 months after signing, because no API path makes a counter-offer and signs it in a pre-booking test. The tenant-isolation rule is already covered by `Another tenant's event does not move the case` and `Another tenant's application returns 404`, and this change adds no new tenant-scoped read.

## Rejected

- **Update the case's amount and tenor on `OfferAccepted`.** It would also change the case header and the All applications list, which the grill kept on the requested terms, and the requested terms would be lost.
- **Make the payload names optional, or add a generic `actor` field.** Optional fields push a `?? 'System'` onto a value that is always known. A generic field doesn't say who the person is.
- **Look up offers one by one with `OffersService.get`.** That is N+1 queries and needs each case's customer ref, which the case view does not have.
- **Take the card title from the booking DTO.** It is null before submission, so the title would still need the lists.
- **Show the accepted terms in the case header with the request as secondary text.** Declined in the grill: out of scope for #74.

## Risks / Trade-offs

- Activity rows written before this change keep `System` for booking steps. No backfill: demo data is reseeded, and history is append-only.
- The counter-offer test edits the offer row directly instead of going through the counter-offer flow. It checks how the list maps amounts, not how a counter-offer is made (which `workflow-credit-approval` already covers).
