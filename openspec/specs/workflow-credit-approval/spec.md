# workflow-credit-approval Specification

## Purpose

The approver's decision on an officer's recommendation (F2 step 07). Each staff user may hold an individual approval authority: a limit and allowed grades (LND-WF-004, without the tenant matrix). An approver approves within that authority, returns the case to the officer, or confirms an officer's decline, which moves the case to `declined`, and never decides a recommendation they made themselves (LND-CMP-011). An approval moves the case to `offer` and publishes `CaseApproved` with the recommended terms at the grade's rate, from which self-service builds the borrower's offer. `GET /v1/approvals` and the staff `approvals` screen list the cases waiting. The demo seed gives Rina Aquino ₱1,000,000 for grades A–C, and F2 runs from submission to disbursed.

## Requirements

### Requirement: Approver approves a recommendation within authority (LND-WF-004)

`POST /v1/cases/{id}/approval` with action `approve` SHALL approve the latest recommendation when its amount is at most the user's approval limit and the decision grade is one of the user's approval grades. It SHALL record the action, user and time on the recommendation, move the case from `approval` to `offer`, answer 201 with action, stage, user and time, and publish one `CaseApproved` with the application id and the recommended amount and tenor at the grade's rate.

#### Scenario: Approver approves a counter-offer within authority

- **GIVEN** tenant A's `SYN-F2-THIN` application for 200000.00 over 36 months was referred with grade C and AI terms 100000.00 over 36 months at 19.20, an officer recommended `counter` 120000.00 over 36 months, and a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in
- **WHEN** the user approves that case
- **THEN** the response is 201 with action `approve`, stage `offer` and the user's display name
- **AND** the case's stage is `offer`
- **AND** one `CaseApproved` is published for tenant A with the application id and approved terms 120000.00 over 36 months at 19.20

### Requirement: Approvals outside authority are refused (LND-WF-004)

An `approve` whose recommended amount is above the user's approval limit, on a case whose decision has no grade or a grade outside the user's approval grades, or by a user with no approval authority, SHALL get a 403 problem whose detail starts with `Above your authority`, and SHALL change nothing and publish nothing.

#### Scenario: An amount above the approver's limit is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `counter` recommendation of 120000.00 over 36 months and grade C, and a staff user of tenant A with role `approver`, approval limit 100000.00 and grades A, B and C is signed in
- **WHEN** the user approves that case
- **THEN** the response is a 403 problem whose detail starts with `Above your authority`, the case is still in stage `approval`, and no `CaseApproved` is published

#### Scenario: A grade outside the approver's grades is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `counter` recommendation of 120000.00 over 36 months and grade C, and a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A and B is signed in
- **WHEN** the user approves that case
- **THEN** the response is a 403 problem whose detail starts with `Above your authority`, the case is still in stage `approval`, and no `CaseApproved` is published

#### Scenario: An approver without authority is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `counter` recommendation of 120000.00 over 36 months, and a staff user of tenant A with role `approver` and no approval limit or grades is signed in
- **WHEN** the user approves that case
- **THEN** the response is a 403 problem whose detail starts with `Above your authority`, and the case is still in stage `approval`

### Requirement: The recommender cannot decide their own recommendation (LND-CMP-011)

A user who made the case's latest recommendation SHALL get a 403 problem for `approve`, `return` and `decline`, whatever roles and authority they hold, and SHALL change nothing.

#### Scenario: The recommending user cannot approve or return

- **GIVEN** a staff user of tenant A with roles `officer` and `approver`, approval limit 1000000.00 and grades A, B and C is signed in, and the user recommended `counter` 120000.00 over 36 months on tenant A's referred `SYN-F2-THIN` case
- **WHEN** the user approves that case, and then returns it
- **THEN** both responses are 403 problems, and the case is still in stage `approval`

#### Scenario: The recommending user cannot decline

- **GIVEN** a staff user of tenant A with roles `officer` and `approver` is signed in, and the user recommended `decline` on tenant A's referred `SYN-F2-THIN` case
- **WHEN** the user declines that case
- **THEN** the response is a 403 problem, and the case is still in stage `approval`

### Requirement: Approver returns a case to the officer (LND-WF-005)

`POST /v1/cases/{id}/approval` with action `return` SHALL record the action, the user and the time on the latest recommendation, move the case from `approval` to `review`, answer 201 with action `return`, stage `review`, the user's display name and the time, and publish nothing. No approval authority SHALL be needed to return. An officer SHALL then be able to recommend on the case again.

#### Scenario: Approver returns a case and the officer recommends again

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `counter` recommendation by an officer, and a staff user of tenant A with role `approver` is signed in
- **WHEN** the user returns that case, and the officer then recommends `counter` 100000.00 over 36 months with a rationale on it
- **THEN** the return's response is 201 with action `return` and stage `review`, and the recommendation's response is 201
- **AND** the case's stage is `approval` and its latest recommendation is 100000.00 over 36 months

### Requirement: The approver's decision is recorded in the case history (LND-WF-011)

An approval SHALL add one activity entry with the approver's display name as actor, stage before `approval` and stage after `offer`, and action `Approved counter-offer ₱<amount> / <tenor> months within authority` for a `counter` or `Approved ₱<amount> / <tenor> months within authority` for an `approve`, with the amount in whole pesos. A return SHALL add one entry with action `Returned to officer`, stage before `approval` and stage after `review`.

#### Scenario: The approval and the return appear in the case history

- **GIVEN** a staff user of tenant A with role `approver`, display name `Synthetic Approver One`, approval limit 1000000.00 and grades A, B and C is signed in, and tenant A has two `SYN-F2-THIN` cases in stage `approval`, each with a `counter` recommendation of 120000.00 over 36 months
- **WHEN** the user approves the first case and returns the second, and opens each case's detail
- **THEN** the first case's last activity has actor `Synthetic Approver One`, action `Approved counter-offer ₱120,000 / 36 months within authority`, stage before `approval` and stage after `offer`
- **AND** the second case's last activity has actor `Synthetic Approver One`, action `Returned to officer`, stage before `approval` and stage after `review`

### Requirement: Only approvers decide, only on their tenant's cases in approval (LND-WF-005)

Only role `approver` SHALL call `POST /v1/cases/{id}/approval`; a missing or unknown action SHALL get a 400 problem. Any other role SHALL get a 403 problem, and a request without a valid staff token a 401 problem. An unknown case or another tenant's case SHALL get a 404 problem and change nothing. A case not in stage `approval` SHALL get a 409 problem that changes nothing and publishes nothing. Two concurrent decisions on one case SHALL move it once.

#### Scenario: An officer gets 403 on approve

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval`, and a staff user of tenant A with role `officer` who did not recommend it is signed in
- **WHEN** the user approves that case
- **THEN** the response is a 403 problem, and the case is still in stage `approval`

#### Scenario: A second approval changes nothing

- **GIVEN** a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in, and the user approved tenant A's `SYN-F2-THIN` case, now in stage `offer`
- **WHEN** the user approves that case again
- **THEN** the response is a 409 problem, the case is still in stage `offer`, only one `CaseApproved` was published for it, and its activity has one approval entry

#### Scenario: Another tenant's case returns 404 on approve

- **GIVEN** tenant B has a `SYN-F2-THIN` case in stage `approval`, and a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in
- **WHEN** the user approves tenant B's case
- **THEN** the response is a 404 problem, and tenant B's case is still in stage `approval`

#### Scenario: Concurrent approvals move the case once

- **GIVEN** a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in, and tenant A has a `SYN-F2-THIN` case in stage `approval`
- **WHEN** the user sends two approvals on it at the same time
- **THEN** one response is 201 and the other a 409 problem, one `CaseApproved` is published, and the case has one approval activity entry

### Requirement: Approvals list with the approver's authority (LND-WF-004)

`GET /v1/approvals` SHALL return to role `approver` (and, read-only, `compliance`) the user's approval authority (limit and grades, or none) and the user's tenant's cases in stage `approval`, newest submission first, each with its case fields, its decision grade and its latest recommendation. Other roles SHALL get a 403 problem.

#### Scenario: The approvals list shows the waiting cases and the authority

- **GIVEN** tenant A has a `SYN-F2-THIN` case in stage `approval` with a `counter` recommendation of 120000.00 over 36 months, tenant B has a case in stage `approval`, and a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in
- **WHEN** the user lists approvals
- **THEN** the response is 200 with authority limit `"1000000.00"` and grades `A`, `B` and `C`, and its cases are tenant A's case only, with grade `C` and recommendation `counter` `"120000.00"` over 36 months

#### Scenario: An officer cannot list approvals

- **GIVEN** a staff user of tenant A with role `officer` is signed in
- **WHEN** the user lists approvals
- **THEN** the response is a 403 problem

### Requirement: Seeded approver authority (LND-WF-004)

Outside production, the demo seed SHALL give the seeded user `approver` (Rina Aquino) approval limit 1000000.00 and grades A, B and C on every run. Other seeded users SHALL hold no approval authority.

#### Scenario: The seeded approver holds ₱1,000,000 for grades A–C

- **GIVEN** the demo seed has run, and the seeded user `approver` is signed in
- **WHEN** the user lists approvals
- **THEN** the authority is limit `"1000000.00"` with grades `A`, `B` and `C`

### Requirement: Approvals screen lists the waiting cases (LND-WF-004)

The staff `approvals` screen SHALL show `Authority ₱<limit> · grades <grades>` (or `No approval authority`) and a table of the cases waiting for approval: applicant (a link to the case), product, requested terms, grade, and the recommendation (`Counter-offer ₱<amount> / <tenor> months`, `Approve ₱<amount> / <tenor> months` or `Decline`, an `Override` pill for an override, and `by <officer>`), or `No recommendations waiting`. Compliance SHALL see the table without buttons.

#### Scenario: Compliance sees the approvals list without buttons

- **GIVEN** the seeded user `officer` recommended `counter` 120000.00 over 36 months on a referred `SYN-F2-THIN` case, and the seeded user `compliance` is signed in
- **WHEN** they open Approvals
- **THEN** the case's row is listed with `Counter-offer ₱120,000 / 36 months`, and the screen has no Approve or Return button

### Requirement: F2 runs from submission to disbursed (LND-WF-009)

A referred application SHALL go from submission through the officer's statement request, the borrower's upload, the officer's counter-offer, the approver's approval, the borrower's acceptance and signature, and ops booking with checker approval, to stage `disbursed`, with the borrower's offer at the approved terms.

#### Scenario: F2 counter-offer is approved, accepted, signed and disbursed

- **GIVEN** tenant A's `PL` product version 1 uses core product `SIM-PL` with fee 1500.00 and grade C rate 19.20, every provider runs in simulated mode, and tenant A has staff users with roles `officer`, `approver` (approval limit 1000000.00, grades A, B and C), `ops` and `opssup`
- **WHEN** borrower `SYN-F2-THIN` submits 200000.00 over 36 months, the officer requests bank statements, the borrower uploads them, the officer recommends `counter` 120000.00 over 36 months with reason code `VERIFIED_INCOME`, the approver approves, and the borrower reads the offer
- **THEN** the offer is 200 with status `pending`, provider mode `simulated`, amount `"120000.00"`, tenor 36 months, annual rate `"19.20"`, installment `"5253.33"`, total interest `"69120.00"`, fee `"1500.00"`, total cost of credit `"70620.00"`, total repayable `"189120.00"` and effective interest rate `"37.67"`
- **AND** when the borrower accepts and signs, ops submits the booking and the checker approves it, the case reaches stage `disbursed`

### Requirement: Approve, return and decline on the approvals screen (LND-WF-004)

For an approver, each row SHALL have a Return button, plus Decline for a `decline` recommendation or Approve otherwise. Decline SHALL first ask `Decline this application?`; Cancel changes nothing. A success SHALL show `Approved. Offer sent to the borrower.`, `Returned to the officer.` or `Declined.` and drop the row. A refusal SHALL show its reason in an alert and keep the row.

#### Scenario: Approver approves a counter-offer from the approvals screen

- **GIVEN** the seeded user `officer` recommended `counter` 120000.00 over 36 months on a referred `SYN-F2-THIN` case, and the seeded user `approver` (Rina Aquino) is signed in
- **WHEN** they open Approvals, see `Authority ₱1,000,000 · grades A–C` and the case's row with `Counter-offer ₱120,000 / 36 months`, `Override` and `by Paolo Tan`, and choose Approve on that row
- **THEN** the screen says `Approved. Offer sent to the borrower.` and the row is gone
- **AND** the case screen shows Offer as the current stage and `Rina Aquino · Approved counter-offer ₱120,000 / 36 months within authority` first in the history

#### Scenario: An approval above authority shows an alert and keeps the case waiting

- **GIVEN** the seeded user `officer` recommended `approve` at the requested terms with a reason code on a referred `SYN-OUTAGE` case, which has no grade, and the seeded user `approver` is signed in
- **WHEN** they open Approvals and choose Approve on that case's row
- **THEN** an alert starting with `Above your authority` is shown, and the row is still listed

#### Scenario: Approver returns a case from the approvals screen

- **GIVEN** the seeded user `officer` recommended `counter` 120000.00 over 36 months on a referred `SYN-F2-THIN` case, and the seeded user `approver` is signed in
- **WHEN** they open Approvals and choose Return on that case's row
- **THEN** the screen says `Returned to the officer.`, the row is gone, and the case screen shows Review as the current stage

#### Scenario: Approver declines a decline recommendation from the approvals screen

- **GIVEN** the seeded user `officer` recommended `decline` with reason code `HIGHER_RISK` on a referred `SYN-F2-THIN` case, and the seeded user `approver` (Rina Aquino) is signed in
- **WHEN** they open Approvals, see the case's row with `Decline` and no Approve button, choose Decline, cancel the dialog, choose Decline again and confirm with Decline in the dialog
- **THEN** after the cancel the row is still listed, and after the confirm the screen says `Declined.` and the row is gone
- **AND** the case screen shows Declined as the current stage and `Rina Aquino · Declined by approver` first in the history

### Requirement: Approver confirms a decline recommendation (LND-WF-005)

`POST /v1/cases/{id}/approval` with action `decline` SHALL record the action, user and time on the latest recommendation, move the case from `approval` to `declined`, add one activity entry with the approver's display name as actor, action `Declined by approver`, stage before `approval` and stage after `declined`, and answer 201 with action `decline`, stage `declined`, the user and the time. It SHALL need no approval authority, publish nothing and leave the decision record unchanged.

#### Scenario: Approver declines a decline recommendation

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `decline` recommendation by an officer, and a staff user of tenant A with role `approver`, display name `Synthetic Approver One` and no approval limit or grades is signed in
- **WHEN** the user declines that case, and opens its detail
- **THEN** the response is 201 with action `decline`, stage `declined` and `Synthetic Approver One`
- **AND** the case's stage is `declined`, and its last activity has actor `Synthetic Approver One`, action `Declined by approver`, stage before `approval` and stage after `declined`
- **AND** the case's decision record is unchanged

#### Scenario: A second decline changes nothing

- **GIVEN** a staff user of tenant A with role `approver` is signed in, and the user declined tenant A's `SYN-F2-THIN` case, now in stage `declined`
- **WHEN** the user declines that case again
- **THEN** the response is a 409 problem, the case is still in stage `declined`, and its activity has one `Declined by approver` entry

#### Scenario: Another tenant's case returns 404 on decline

- **GIVEN** tenant B has a `SYN-F2-THIN` case in stage `approval` with a `decline` recommendation, and a staff user of tenant A with role `approver` is signed in
- **WHEN** the user declines tenant B's case
- **THEN** the response is a 404 problem, and tenant B's case is still in stage `approval`

### Requirement: The approval action matches the recommendation (LND-WF-005)

A `decline` on a case whose latest recommendation is `approve` or `counter`, and an `approve` on a case whose latest recommendation is `decline`, SHALL get a 422 problem that changes nothing.

#### Scenario: Approving a decline recommendation is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `decline` recommendation, and a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in
- **WHEN** the user approves that case
- **THEN** the response is a 422 problem, and the case is still in stage `approval`

#### Scenario: Declining a counter-offer recommendation is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `counter` recommendation of 120000.00 over 36 months, and a staff user of tenant A with role `approver` is signed in
- **WHEN** the user declines that case
- **THEN** the response is a 422 problem, the case is still in stage `approval`, and its activity has no `Declined by approver` entry
