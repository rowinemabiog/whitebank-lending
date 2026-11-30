# workflow-case-tracking Specification

## Purpose

Every submitted application becomes a case whose stage follows the domain events, from Submitted to Disbursed or Declined, with an activity entry for each transition. Staff in the applications roles list and read their tenant's cases, and see them on the All applications screen.

## Requirements

### Requirement: A submitted application becomes a case (LND-WF-001)

On `ApplicationSubmitted`, the system SHALL create one case in the event's tenant. The case SHALL hold the application id, display name, product code and version, amount, tenor, channel, stage `submitted`, and the event time as its submission time. A second `ApplicationSubmitted` for an application that already has a case in that tenant SHALL change nothing.

#### Scenario: Submitted application creates a case

- **GIVEN** the API is booted and a staff user of tenant A with role `officer` is signed in
- **WHEN** `ApplicationSubmitted` is published for tenant A with a new application id, display name `Synthetic Applicant Six`, product `PL` version 1, amount 150000.00, tenor 24 months and channel `mobile`
- **THEN** the user's case list includes one case for that application with those values, the amount as the string `"150000.00"`, and stage `submitted`

#### Scenario: Duplicate submission does not create a second case

- **GIVEN** the API is booted and tenant A has a case for an application
- **WHEN** `ApplicationSubmitted` is published again for tenant A with the same application id
- **THEN** tenant A still has exactly one case for that application, and its activity has one entry

### Requirement: Decisions move the case (LND-WF-001)

On `DecisionMade` for an application with a case in the event's tenant, the system SHALL move the case to `offer` when the outcome is approved (from `submitted` or `review`), to `review` when referred (from `submitted`), and to `declined` when declined (from `submitted` or `review`). No other stage SHALL change on a decision.

#### Scenario: Approve moves the case to Offer

- **GIVEN** the API is booted and tenant A has a case in stage `submitted`
- **WHEN** `DecisionMade` with outcome `approved` is published for tenant A for that application
- **THEN** the case's stage is `offer`

#### Scenario: Refer moves the case to Review

- **GIVEN** the API is booted and tenant A has a case in stage `submitted`
- **WHEN** `DecisionMade` with outcome `referred` is published for tenant A for that application
- **THEN** the case's stage is `review`

#### Scenario: Decline closes the case

- **GIVEN** the API is booted and tenant A has a case in stage `submitted`
- **WHEN** `DecisionMade` with outcome `declined` is published for tenant A for that application
- **THEN** the case's stage is `declined`, and the case appears in the closed list and not in the open list

#### Scenario: A later decision moves a referred case

- **GIVEN** the API is booted and tenant A has a case in stage `review`
- **WHEN** `DecisionMade` with outcome `approved` is published for tenant A for that application
- **THEN** the case's stage is `offer`

### Requirement: Acceptance, signing and booking move the case (LND-WF-001)

For an application with a case in the event's tenant, the system SHALL move the case from `offer` to `documentation` on `OfferAccepted`, from `offer` or `documentation` to `booking` on `AgreementSigned` (a signature also stands for the acceptance when `OfferAccepted` was lost), from `booking` to `pending_checker` on `BookingSubmitted`, and from `pending_checker` to `disbursed` on `LoanBooked`.

#### Scenario: An approved case moves through to Disbursed

- **GIVEN** the API is booted and tenant A has a case in stage `offer`
- **WHEN** `OfferAccepted`, `AgreementSigned`, `BookingSubmitted` and `LoanBooked` are published in that order for tenant A for that application
- **THEN** the case's stage is `disbursed`, and the case appears in the closed list

#### Scenario: A signature on a case still in offer moves it to booking

- **GIVEN** the API is booted and tenant A has a case in stage `offer`
- **WHEN** `AgreementSigned` is published for tenant A for that application, with no `OfferAccepted` before it
- **THEN** the case's stage is `booking`, and its last activity is `Agreement signed` from `offer` to `booking`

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

### Requirement: Every transition is recorded in the case activity (LND-WF-011)

The system SHALL add one activity entry when a case is created and one for each stage change, document request, borrower upload and statement analysis. Each entry SHALL hold the actor (`System` for an event or an analysis, the staff user's display name for a staff action, the applicant's display name for a borrower action), an action without the applicant's personal data, the time, the stage before (none on creation) and the stage after. Case detail SHALL return the activity oldest first.

#### Scenario: Each transition logs a System activity with stage before and after

- **GIVEN** the API is booted and a staff user of tenant A with role `officer` is signed in
- **WHEN** `ApplicationSubmitted` with channel `mobile` and then `DecisionMade` with outcome `approved` are published for tenant A for a new application, and the user opens that case's detail
- **THEN** the activity has two entries, oldest first: actor `System`, action `Application submitted from mobile app`, no stage before, stage after `submitted`; then actor `System`, action `Approved; offer ready`, stage before `submitted`, stage after `offer`

### Requirement: Staff list cases of their tenant (LND-WF-001)

`GET /v1/cases` SHALL list the signed-in user's tenant's cases, newest submission first, filtered by `status`: `open` (default; every stage except `declined` and `disbursed`), `closed` (`declined` or `disbursed`) or `all`. Any other `status` SHALL get a 400 problem.

#### Scenario: Open list excludes closed cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user lists cases without a status
- **THEN** the response is 200, contains the seeded cases in stages `submitted`, `review`, `offer` and `booking`, and contains no case in stage `declined` or `disbursed`

#### Scenario: All list returns every case

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user lists cases with status `all`
- **THEN** the response is 200 and contains all six seeded cases, newest submission first

#### Scenario: Unknown status is refused

- **GIVEN** the seeded user `officer` is signed in
- **WHEN** the user lists cases with status `pending`
- **THEN** the response is a 400 problem

#### Scenario: Another tenant's cases are never listed

- **GIVEN** tenant B has a case, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user lists cases with status `all`, and asks for tenant B's case's detail
- **THEN** the list does not contain tenant B's case, and the detail response is a 404 problem

### Requirement: Staff read one case of their tenant (LND-WF-011)

`GET /v1/cases/{id}` SHALL return one case of the signed-in user's tenant with its activity. An unknown id, or another tenant's case, SHALL get a 404 problem.

#### Scenario: Unknown case returns 404

- **GIVEN** the seeded user `officer` is signed in
- **WHEN** the user asks for the detail of a case id that does not exist
- **THEN** the response is a 404 problem

### Requirement: Case routes are limited to the applications roles (LND-WF-001)

Roles `branch`, `officer`, `approver` and `compliance` MAY call `GET /v1/cases` and `GET /v1/cases/{id}`. Any other role SHALL get a 403 problem, and a request without a valid staff token SHALL get a 401 problem.

#### Scenario: The collections role gets 403

- **GIVEN** the seeded user `collections` is signed in
- **WHEN** the user lists cases, and asks for a seeded case's detail
- **THEN** both responses are 403 problem details

#### Scenario: Unauthenticated case request is refused

- **GIVEN** the demo seed has run
- **WHEN** a client lists cases without a token, and asks for a seeded case's detail without a token
- **THEN** both responses are 401 problem details

### Requirement: Demo cases outside production (LND-WF-001)

The demo seed SHALL give the Phase 1 tenant six synthetic cases with their activity: `Synthetic Applicant One` (`submitted`), `Synthetic Applicant Two` (`review`), `Synthetic Applicant Three` (`offer`), `Synthetic Applicant Four` (`declined`), `Synthetic Applicant Five` (`disbursed`) and `Synthetic Applicant Eleven` (`booking`, its documents signed). Running the seed again SHALL change nothing.

#### Scenario: Demo seed runs again without duplicate cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the demo seed runs again and the user lists cases with status `all`
- **THEN** the list contains each of the six seeded applicants exactly once

### Requirement: All applications screen (LND-WF-001)

The staff `apps` screen ("All applications") SHALL list the signed-in user's tenant's cases with the tabs In progress (default), Closed and All. Each row SHALL show the applicant's display name and application id, the product name and channel, the amount in whole pesos and the tenor, the stage, and the submission time. A tab with no cases SHALL say "No applications".

#### Scenario: All applications shows in-progress cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications
- **THEN** the In progress tab is selected and the table shows `Synthetic Applicant One`, `Two`, `Three` and `Eleven` with stages Submitted, Review, Offer and Booking, and does not show `Synthetic Applicant Four` or `Five`

#### Scenario: Closed tab shows declined and disbursed cases

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose Closed
- **THEN** the table shows `Synthetic Applicant Four` with stage Declined and `Synthetic Applicant Five` with stage Disbursed, and no other seeded applicant

#### Scenario: All tab shows every case

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose All
- **THEN** the table shows all six seeded applicants, with `Synthetic Applicant One` showing Personal loan, Mobile app, ₱150,000 and 24 months

### Requirement: Staff-assisted creation names the staff user (LND-WF-011, LND-INT-005)

When a staff user submitted the application on the customer's behalf, the case's creation entry SHALL have that staff user's display name as actor instead of `System`. Its action, time and stages SHALL be as for any other creation entry.

#### Scenario: Staff-assisted creation names the staff user

- **GIVEN** the API is booted and a staff user of tenant A with role `officer` is signed in
- **WHEN** `ApplicationSubmitted` with channel `branch`, assisted by `Synthetic Assisting Officer`, is published for tenant A for a new application, and the user opens that case's detail
- **THEN** the first activity entry has actor `Synthetic Assisting Officer`, action `Application submitted from branch`, no stage before and stage after `submitted`

### Requirement: Booking steps name the maker and the checker (LND-WF-011, LND-WF-005)

The activity entry for the move to `pending_checker` SHALL have as actor the maker's display name carried by `BookingSubmitted`, and the entry for the move to `disbursed` SHALL have the checker's display name carried by `LoanBooked`, instead of `System`. Their actions, times and stages SHALL be as for any other transition entry. Every other event-driven entry SHALL keep actor `System`.

#### Scenario: Booking steps name the maker and the checker

- **GIVEN** the API is booted, tenant A has a case in stage `booking`, and a staff user of tenant A with role `officer` is signed in
- **WHEN** `BookingSubmitted` with maker name `Synthetic Maker` and then `LoanBooked` with checker name `Synthetic Checker` are published for tenant A for that application, and the user opens that case's detail
- **THEN** the last two activity entries, oldest first, are: actor `Synthetic Maker`, action `Booking submitted for checker`, stage before `booking`, stage after `pending_checker`; then actor `Synthetic Checker`, action `Loan booked in core`, stage before `pending_checker`, stage after `disbursed`
- **AND** every earlier entry has actor `System`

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
