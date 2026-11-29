## MODIFIED Requirements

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
