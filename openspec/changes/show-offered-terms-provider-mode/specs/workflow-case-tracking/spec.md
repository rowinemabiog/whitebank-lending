## ADDED Requirements

### Requirement: Cases carry their offered terms (LND-WF-001)

`GET /v1/cases` and `GET /v1/cases/{id}` SHALL return, next to the requested amount and tenor, the case's offered amount (a decimal string) and offered tenor, both none until an offer exists. An approved `DecisionMade` with recommended terms SHALL set them to those terms. An approver's approval SHALL set them to the approved recommendation's amount and tenor. The requested amount and tenor SHALL NOT change.

#### Scenario: An approval with terms sets the offered terms

- **GIVEN** the API is booted, tenant A has a case for 150000.00 over 24 months in stage `submitted`, and a staff user of tenant A with role `officer` is signed in
- **WHEN** `DecisionMade` with outcome `approved` and recommended terms 150000.00 over 24 months is published for tenant A for that application, and the user lists cases
- **THEN** the case has offered amount `"150000.00"` and offered tenor 24

#### Scenario: A referral sets no offered terms

- **GIVEN** the API is booted, tenant A has a case in stage `submitted`, and a staff user of tenant A with role `officer` is signed in
- **WHEN** `DecisionMade` with outcome `referred` and recommended terms is published for tenant A for that application, and the user opens that case's detail
- **THEN** the case has no offered amount and no offered tenor

#### Scenario: An approver's counter-offer becomes the offered terms

- **GIVEN** an F2 application for 200000.00 over 36 months was referred, the officer recommended a counter-offer of 120000.00 over 36 months, and the seeded user `approver` is signed in
- **WHEN** the approver approves it and opens that case's detail
- **THEN** the case has amount `"200000.00"`, tenor 36, offered amount `"120000.00"` and offered tenor 36

### Requirement: All applications shows the offered terms (LND-WF-001)

Once a case has offered terms, its All applications row SHALL show the offered amount and tenor, followed by "requested" and the requested amount (and requested tenor when it differs) when they differ from the request. Before an offer, the row SHALL show the requested amount with the tenor labelled "Requested".

#### Scenario: All applications shows a counter-offer's terms and the request

- **GIVEN** the demo seed has run, an F2 application for ₱200,000 over 36 months was referred, the officer recommended a counter-offer of ₱120,000 over 36 months, the approver approved it, and the seeded user `officer` is signed in
- **WHEN** they open All applications
- **THEN** that applicant's row shows ₱120,000 and `36 months · requested ₱200,000`

#### Scenario: All applications labels a request and omits it from a matching offer

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications
- **THEN** `Synthetic Applicant One` shows ₱150,000 and `Requested · 24 months`, and `Synthetic Applicant Three` shows ₱150,000 and `24 months` with no `requested` text

## MODIFIED Requirements

### Requirement: Events that do not fit the case change nothing (LND-WF-001)

An event whose application has no case in the event's tenant, or whose case is not in a stage the event moves from, SHALL change nothing and add no activity. The system SHALL log a warning that holds the event id, event name and the case's current stage (if any), and no display name, amount or other payload value.

#### Scenario: An out-of-order event changes nothing

- **GIVEN** the API is booted and tenant A has a case for display name `Synthetic Applicant Six` in stage `submitted`
- **WHEN** `LoanBooked` is published for tenant A for that application
- **THEN** the case's stage is still `submitted`, its activity has one entry, and one warning is logged that contains the event id and `LoanBooked` and does not contain `Synthetic Applicant Six`

#### Scenario: Another tenant's event does not move the case

- **GIVEN** the API is booted and tenant A has a case in stage `submitted`
- **WHEN** `DecisionMade` with outcome `approved` and recommended terms is published for tenant B with that case's application id
- **THEN** tenant A's case is still in stage `submitted` and has no offered terms
