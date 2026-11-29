# workflow-recommendation Specification

## Purpose

The loan officer's recommendation on a referred case: approve, counter-offer or decline, with terms checked against the pinned product version's limits and compared with the AI terms in the decision record. A recommendation that differs from the AI terms is an override and needs a reason code (LND-AIS-011). The case moves from Review to Approval with a history entry by the officer, case detail returns the latest recommendation, and the staff `case` screen gives officers a "Recommend decision" button that opens a "Recommend a decision" dialog. The demo seed provides a referred F2 case.

## Requirements

### Requirement: Officer recommends a decision on a case in review (LND-WF-006)

`POST /v1/cases/{id}/recommendation` SHALL take a decision (`approve`, `counter` or `decline`), an amount (a decimal string), a tenor in months, an optional reason code and a rationale of 1 to 2000 characters. On success the system SHALL store the recommendation with the officer, the time and the AI terms it was compared against, move the case from `review` to `approval`, and answer 201 with it. A missing or malformed field SHALL get a 400 problem.

#### Scenario: Officer recommends a counter-offer with a reason code

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F2-THIN` application for 200000.00 over 36 months was referred with AI terms 100000.00 over 36 months
- **WHEN** the user recommends `counter`, amount 120000.00 over 36 months, reason code `VERIFIED_INCOME` and a rationale, for that case
- **THEN** the response is 201 with decision `counter`, amount `"120000.00"`, 36 months, reason code `VERIFIED_INCOME`, override true and AI terms `"100000.00"` over 36 months
- **AND** the case's stage is `approval`

#### Scenario: A recommendation without a rationale is refused

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a referred case
- **WHEN** the user recommends `counter`, amount 120000.00 over 36 months and reason code `VERIFIED_INCOME`, with no rationale
- **THEN** the response is a 400 problem, and the case is still in stage `review`

### Requirement: Each decision takes its own terms (LND-WF-006)

`approve` and `counter` SHALL require the amount and tenor, and `decline` SHALL refuse them. An `approve` SHALL equal the case's requested amount and tenor. A request that breaks this SHALL get a 422 problem that changes nothing.

#### Scenario: An approval must match the requested terms

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a referred case for 200000.00 over 36 months
- **WHEN** the user recommends `approve`, amount 150000.00 over 36 months, reason code `VERIFIED_INCOME` and a rationale
- **THEN** the response is a 422 problem, and the case is still in stage `review`

#### Scenario: A decline with terms is refused

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a referred case
- **WHEN** the user recommends `decline` with amount 100000.00 over 36 months, reason code `HIGHER_RISK` and a rationale
- **THEN** the response is a 422 problem, and the case is still in stage `review`

### Requirement: Recommended terms stay within the product's limits (LND-WF-006)

The amount and tenor of an `approve` or `counter` SHALL lie within the minimum and maximum amount and tenor of the product version the application is pinned to. Terms outside them SHALL get a 422 problem that changes nothing.

#### Scenario: An amount outside the product's limits is refused

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a referred case on a product version with amounts from 20000.00 to 500000.00
- **WHEN** the user recommends `counter`, amount 600000.00 over 36 months, reason code `VERIFIED_INCOME` and a rationale
- **THEN** the response is a 422 problem, and the case is still in stage `review` with no recommendation

### Requirement: Overrides need a reason code (LND-AIS-011)

A reason code SHALL be one of `VERIFIED_INCOME`, `DEPOSIT_RELATIONSHIP`, `ADDITIONAL_DOCUMENTS`, `COLLATERAL_OR_GUARANTOR`, `POLICY_EXCEPTION` or `HIGHER_RISK`. The AI terms are the decision record's recommended terms. A recommendation SHALL be an override when it declines while AI terms exist, or approves or counters with no AI terms or with other terms than the AI terms. An override without a reason code SHALL get a 422 problem that changes nothing. The override flag SHALL be stored.

#### Scenario: An override without a reason code is refused

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F2-THIN` application was referred with AI terms 100000.00 over 36 months
- **WHEN** the user recommends `counter`, amount 120000.00 over 36 months and a rationale, with no reason code
- **THEN** the response is a 422 problem, and the case is still in stage `review` with no recommendation

#### Scenario: A recommendation matching the AI terms needs no reason code

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F2-THIN` application was referred with AI terms 100000.00 over 36 months
- **WHEN** the user recommends `counter`, amount 100000.00 over 36 months and a rationale, with no reason code
- **THEN** the response is 201 with override false and no reason code, and the case's stage is `approval`

#### Scenario: Without AI terms every approval is an override

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-OUTAGE` application was referred without a score
- **WHEN** the user recommends `approve` at the requested amount and tenor with a rationale and no reason code
- **THEN** the response is a 422 problem, and the case is still in stage `review`

### Requirement: The recommendation is recorded in the case history (LND-WF-011)

Moving a case to `approval` SHALL add one activity entry with the officer's display name as actor, stage before `review` and stage after `approval`. Its action SHALL be `Recommended approval ₱<amount> / <tenor> months`, `Recommended counter-offer ₱<amount> / <tenor> months` or `Recommended decline`, with the amount in whole pesos. An override SHALL add ` · override: <reason code text>`. The action SHALL NOT contain the rationale.

#### Scenario: The override and its reason code appear in the case history

- **GIVEN** a staff user of tenant A with role `officer` and display name `Synthetic Officer One` is signed in, and tenant A's `SYN-F2-THIN` application was referred with AI terms 100000.00 over 36 months
- **WHEN** the user recommends `counter`, amount 120000.00 over 36 months, reason code `VERIFIED_INCOME` and the rationale `Statements confirm salary`, and opens the case detail
- **THEN** the last activity has actor `Synthetic Officer One`, action `Recommended counter-offer ₱120,000 / 36 months · override: Verified income supports a higher amount`, stage before `review` and stage after `approval`
- **AND** no activity contains `Statements confirm salary`

### Requirement: Only officers recommend, only on their tenant's cases in review (LND-WF-001)

Only role `officer` SHALL call `POST /v1/cases/{id}/recommendation`. Any other role SHALL get a 403 problem, and a request without a valid staff token a 401 problem. An unknown case or another tenant's case SHALL get a 404 problem and change nothing. A case not in stage `review`, or with an open document request, SHALL get a 409 problem. Two concurrent recommendations on one case SHALL move it once.

#### Scenario: Approver and ops users get 403

- **GIVEN** the demo seed has run, and the seeded users `approver` and `ops` are signed in
- **WHEN** each recommends `counter`, amount 120000.00 over 36 months, reason code `VERIFIED_INCOME` and a rationale, on `Synthetic Applicant Two`
- **THEN** both responses are 403 problems, and the case is still in stage `review`

#### Scenario: A case not in review returns 409

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a case the user already recommended, now in stage `approval`
- **WHEN** the user recommends `counter` on it again
- **THEN** the response is a 409 problem, and the case keeps one recommendation

#### Scenario: Another tenant's case returns 404

- **GIVEN** tenant B has a referred case in stage `review`, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user recommends `counter`, amount 120000.00 over 36 months, reason code `VERIFIED_INCOME` and a rationale, on tenant B's case
- **THEN** the response is a 404 problem, and tenant B's case is still in stage `review` with no recommendation

#### Scenario: Concurrent recommendations move the case once

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a referred case in stage `review`
- **WHEN** the user sends two matching recommendations on it at the same time
- **THEN** one response is 201 and the other a 409 problem, and the case has one recommendation and one `approval` activity entry

#### Scenario: A case waiting for documents returns 409 on recommend

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and the user requested bank statements on tenant A's referred case
- **WHEN** the user recommends `counter`, amount 120000.00 over 36 months, reason code `VERIFIED_INCOME` and a rationale, on that case
- **THEN** the response is a 409 problem, and the case is still in stage `review` with no recommendation

### Requirement: Approval is an open stage that decisions do not move (LND-WF-001)

`approval` SHALL be a case stage that the open case list includes and the closed list leaves out. A domain event SHALL NOT move a case out of `approval`.

#### Scenario: A case in approval stays open and ignores a late decision

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a case in stage `approval`
- **WHEN** `DecisionMade` with outcome `approved` is published for tenant A for that application, and the user lists open cases
- **THEN** the case is still in stage `approval` and is in the open list

### Requirement: Case detail returns the latest recommendation (LND-WF-006)

`GET /v1/cases/{id}` SHALL return the case's latest recommendation: decision, amount, tenor, reason code, override flag, AI amount and tenor, rationale, the recommending user's display name and the time. A case with no recommendation SHALL return none.

#### Scenario: Case detail shows the recommendation and the AI terms

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and the user recommended `counter`, amount 120000.00 over 36 months with reason code `VERIFIED_INCOME` on tenant A's referred `SYN-F2-THIN` case
- **WHEN** the user opens that case's detail
- **THEN** the recommendation has decision `counter`, amount `"120000.00"`, 36 months, reason code `VERIFIED_INCOME`, override true, AI terms `"100000.00"` over 36 months and the user's display name
- **AND** the decision's recommended terms are `"100000.00"` over 36 months at `"19.20"`

### Requirement: Recommend a decision on the case screen (LND-WF-006)

On a case in `review` with no open document request, an officer's "Next action" card on the staff `case` screen SHALL have a "Recommend decision" button that opens a "Recommend a decision" dialog: the AI recommendation (`AI recommendation: approve ₱<amount> over <tenor> months`, or no AI terms), the decision, amount, tenor, reason code and rationale, and "Send to approver". A refusal SHALL show its reason in the dialog, keep the values and leave the case in `review`.

#### Scenario: Officer sends a counter-offer from the case screen

- **GIVEN** the seeded tenant has a referred `SYN-F2-THIN` case for 200000.00 over 36 months, and the seeded user `officer` (Paolo Tan) is signed in
- **WHEN** they open the case, choose "Recommend decision", see `AI recommendation: approve ₱100,000 over 36 months`, choose Counter-offer, amount 120000, 36 months, reason "Verified income supports a higher amount", enter a rationale and choose "Send to approver"
- **THEN** Approval is the current stage, the history lists `Recommended counter-offer ₱120,000 / 36 months · override: Verified income supports a higher amount` by Paolo Tan first, and the Next action card says `Paolo Tan recommends a counter-offer of ₱120,000 over 36 months` with the override reason and no "Recommend decision" button

#### Scenario: A missing reason code shows an error and keeps the case in review

- **GIVEN** the seeded tenant has a referred `SYN-F2-THIN` case for 200000.00 over 36 months, and the seeded user `officer` is signed in
- **WHEN** they open the case, choose "Recommend decision", choose Decline, no reason code, enter a rationale and choose "Send to approver"
- **THEN** an alert in the dialog says the recommendation differs from the AI recommendation and needs a reason code, Decline and the rationale are still filled in, and Review is still the current stage

### Requirement: Only officers can recommend from the case screen (LND-WF-006)

Only an officer on a case in `review` with no open document request SHALL see the "Recommend decision" button. On a case in `approval`, the Next action card SHALL show the latest recommendation read-only. While a document request is open, it SHALL show the waiting message of the document request. On a case in `disbursed`, it SHALL show the booked loan (`booking-core-booking`). Otherwise it SHALL say `No action for your role at this stage.`

#### Scenario: An approver sees no recommend form

- **GIVEN** the demo seed has run, and the seeded user `approver` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant Two`
- **THEN** the case screen shows Review as the current stage, no "Recommend decision" button, and `No action for your role at this stage.` in the Next action card

### Requirement: Referred F2 demo case (LND-WF-001)

Outside production, the demo seed SHALL submit `Synthetic Applicant Two` as the F2 persona `SYN-F2-THIN` (new to the bank, aged 27, ₱200,000 over 36 months, declared monthly income ₱56,000, web) and let the automated decision refer it, in place of the earlier raw row. Running the seed again SHALL NOT submit it again.

#### Scenario: The F2 demo case is referred with AI terms

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case detail of `Synthetic Applicant Two`
- **THEN** the case is in stage `review` with customer reference `SYN-F2-THIN`, and the decision has outcome `referred`, score 610, grade C, the thin-file and score-band triggers, and recommended terms `"100000.00"` over 36 months at `"19.20"`
