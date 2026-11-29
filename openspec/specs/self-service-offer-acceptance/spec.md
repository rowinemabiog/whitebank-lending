# self-service-offer-acceptance Specification

## Purpose

The offer a borrower sees after an automated approval or an approver's approval: the approved terms with the product fee and core-quoted disclosure figures (installment, total interest, total repayable, EIR, total cost of credit), labelled with the core provider mode, read by the application's own borrower through the channel API, and the borrower's acknowledged, idempotent acceptance that publishes `OfferAccepted`. A core outage keeps the approval and quotes again on read. The EIR is core's and does not include the fee yet.

## Requirements

### Requirement: An approval becomes an offer with core-quoted disclosure figures (LND-SS-002)

On `DecisionMade` `approved` with recommended terms, or on `CaseApproved`, the system SHALL store one offer at those terms with the pinned version's fee. Its installment, total interest, total repayable and EIR SHALL be core's quote for the version's core product, labelled with the provider mode; total cost of credit SHALL be interest plus fee. `GET /v1/applications/{id}/offer` SHALL return it to the borrower, status `pending`, disclosure version `TIL-PH-2026.1`.

#### Scenario: F1 approval gets an offer with core's exact figures

- **GIVEN** the tenant's `PL` product version 1 uses core product `SIM-PL` with fee 1500.00 and grade A rate 14.40, the tenant has `PL` rule set version 1, every provider runs in simulated mode, and borrower `SYN-F1-PRIME` submitted an application for 150000.00 over 24 months that was approved
- **WHEN** the borrower asks for the application's offer
- **THEN** the response is 200 with status `pending`, provider mode `simulated`, amount `"150000.00"`, tenor 24 months, annual rate `"14.40"`, installment `"8050.00"`, total interest `"43200.00"`, fee `"1500.00"`, total cost of credit `"44700.00"`, total repayable `"193200.00"`, effective interest rate `"28.81"`, disclosure version `TIL-PH-2026.1` and no acceptance

#### Scenario: An approver's counter-offer gets an offer at the approved terms

- **GIVEN** the tenant's `PL` product version 1 uses core product `SIM-PL` with fee 1500.00, every provider runs in simulated mode, and borrower `SYN-F2-THIN` submitted an application for 200000.00 over 36 months that was referred
- **WHEN** `CaseApproved` with approved terms 120000.00 over 36 months at 19.20 is published for the tenant for that application, and the borrower asks for the application's offer
- **THEN** the response is 200 with status `pending`, provider mode `simulated`, amount `"120000.00"`, tenor 36 months, annual rate `"19.20"`, installment `"5253.33"`, total interest `"69120.00"`, fee `"1500.00"`, total cost of credit `"70620.00"`, total repayable `"189120.00"`, effective interest rate `"37.67"`, disclosure version `TIL-PH-2026.1` and no acceptance

### Requirement: One offer per application (LND-SS-002)

A second `DecisionMade` with outcome `approved`, or a `CaseApproved`, for an application that already has an offer in that tenant SHALL change nothing.

#### Scenario: A second approval does not replace the offer

- **GIVEN** the F1 application has an offer for 150000.00 over 24 months at 14.40
- **WHEN** `DecisionMade` with outcome `approved` and recommended terms 100000.00 over 12 months at 14.40 is published again for the tenant for that application, and then `CaseApproved` with approved terms 100000.00 over 12 months at 14.40
- **THEN** the borrower's offer still has the same id, amount `"150000.00"` and tenor 24 months

### Requirement: Only approvals have an offer (LND-SS-002)

`GET /v1/applications/{id}/offer` SHALL return a 404 problem for an application whose decision was not an approval and that no approver approved, and for an unknown application.

#### Scenario: Referred and declined applications have no offer

- **GIVEN** the tenant's `PL` product version 1 and rule set version 1, and every provider runs in simulated mode
- **WHEN** borrower `SYN-FRAUD-HIGH` submits an application, which is referred, borrower `SYN-F6-SANCTIONS` submits one, which is declined, and each asks for its application's offer once the decision is made
- **THEN** both responses are 404 problems

### Requirement: Offer for its own borrower and tenant only (LND-NFR-007)

`GET /v1/applications/{id}/offer` and `POST /v1/applications/{id}/offer/acceptance` SHALL return a 404 problem to a channel caller of another tenant, and to a caller whose customer reference is not the application's, and SHALL change nothing and publish nothing.

#### Scenario: Another tenant or borrower cannot read or accept the offer

- **GIVEN** the F1 application of tenant A has a pending offer
- **WHEN** a channel client of tenant B asks for that offer and accepts it, and a channel client of tenant A does the same with customer reference `SYN-OTHER-001`
- **THEN** all four responses are 404 problems, the offer is still `pending`, and no `OfferAccepted` is published

### Requirement: Core outage keeps the approval (LND-SS-002)

When core banking fails the quote while the offer is created, the system SHALL still store the offer with its terms. Reading or accepting an offer without figures SHALL quote core again and store the figures when it answers. While core is unavailable, both SHALL return a 503 problem, and acceptance SHALL record nothing and publish nothing.

#### Scenario: Core outage returns 503 and records no acceptance

- **GIVEN** the tenant's product uses core product `SIM-OUTAGE`, and an application of borrower `SYN-CUST-OUTAGE` on it was approved with recommended terms 150000.00 over 24 months at 14.40
- **WHEN** the borrower asks for the offer, then accepts it with the acknowledgment and disclosure version `TIL-PH-2026.1`
- **THEN** both responses are 503 problems, and no `OfferAccepted` is published

### Requirement: Acceptance requires acknowledging the current disclosure (LND-CMP-002)

`POST /v1/applications/{id}/offer/acceptance` SHALL take `acknowledged`, `disclosureVersion` and `channel` (`mobile` or `web`). When `acknowledged` is not `true`, or `disclosureVersion` is not the offer's disclosure version, the system SHALL return a 422 problem, keep the offer `pending` and publish nothing.

#### Scenario: Acceptance without acknowledgment is refused

- **GIVEN** the F1 application has a pending offer
- **WHEN** the borrower accepts it with `acknowledged` false, and again with no `acknowledged`, each with disclosure version `TIL-PH-2026.1` and channel `mobile`
- **THEN** both responses are 422 problems, the offer is still `pending`, and no `OfferAccepted` is published

#### Scenario: Acceptance of another disclosure version is refused

- **GIVEN** the F1 application has a pending offer with disclosure version `TIL-PH-2026.1`
- **WHEN** the borrower accepts it with the acknowledgment, disclosure version `TIL-PH-2025.9` and channel `mobile`
- **THEN** the response is a 422 problem, the offer is still `pending`, and no `OfferAccepted` is published

### Requirement: Acceptance is recorded and announced (LND-SS-002)

An accepted acknowledgment SHALL record the disclosure version, the time and the channel on the offer, return 201 with them, set the offer's status to `accepted`, and publish one `OfferAccepted` for the tenant with the application id, the offer id and the offer's amount, tenor and annual rate.

#### Scenario: Borrower accepts the offer

- **GIVEN** the F1 application has a pending offer for 150000.00 over 24 months at 14.40
- **WHEN** the borrower accepts it with the acknowledgment, disclosure version `TIL-PH-2026.1` and channel `mobile`
- **THEN** the response is 201 with disclosure version `TIL-PH-2026.1`, channel `mobile` and the acceptance time
- **AND** the offer's status is `accepted` with that acceptance
- **AND** one `OfferAccepted` is published for the tenant with the application id, the offer id and accepted terms 150000.00 over 24 months at 14.40

### Requirement: Repeating the acceptance changes nothing (LND-SS-002)

Accepting an offer that is already accepted SHALL return 200 with the first acceptance, change nothing and publish nothing, whatever channel the repeat sends.

#### Scenario: Repeating the acceptance changes nothing

- **GIVEN** the borrower accepted the F1 offer from channel `mobile`
- **WHEN** the borrower accepts it again with the acknowledgment, disclosure version `TIL-PH-2026.1` and channel `web`
- **THEN** the response is 200 with the first acceptance's time and channel `mobile`, and no second `OfferAccepted` is published
