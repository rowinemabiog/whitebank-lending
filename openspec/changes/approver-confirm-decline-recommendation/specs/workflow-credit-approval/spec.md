## ADDED Requirements

### Requirement: Approver confirms a decline recommendation (LND-WF-005)

`POST /v1/cases/{id}/approval` with action `decline` SHALL confirm the latest recommendation when its decision is `decline`. It SHALL record the action, user and time on the recommendation, move the case from `approval` to `declined`, add one activity entry with the approver's display name as actor, action `Declined by approver`, stage before `approval` and stage after `declined`, answer 201 with action `decline`, stage `declined`, the user's display name and the time, publish nothing and leave the decision record unchanged. No approval authority SHALL be needed to decline. A `decline` on a case whose latest recommendation is `approve` or `counter`, and an `approve` on a case whose latest recommendation is `decline`, SHALL get a 422 problem that changes nothing.

#### Scenario: Approver declines a decline recommendation

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `decline` recommendation by an officer, and a staff user of tenant A with role `approver`, display name `Synthetic Approver One` and no approval limit or grades is signed in
- **WHEN** the user declines that case, and opens its detail
- **THEN** the response is 201 with action `decline`, stage `declined` and `Synthetic Approver One`
- **AND** the case's stage is `declined`, and its last activity has actor `Synthetic Approver One`, action `Declined by approver`, stage before `approval` and stage after `declined`
- **AND** the case's decision record is unchanged

#### Scenario: Approving a decline recommendation is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `decline` recommendation, and a staff user of tenant A with role `approver`, approval limit 1000000.00 and grades A, B and C is signed in
- **WHEN** the user approves that case
- **THEN** the response is a 422 problem, and the case is still in stage `approval`

#### Scenario: Declining a counter-offer recommendation is refused

- **GIVEN** tenant A's `SYN-F2-THIN` case is in stage `approval` with a `counter` recommendation of 120000.00 over 36 months, and a staff user of tenant A with role `approver` is signed in
- **WHEN** the user declines that case
- **THEN** the response is a 422 problem, the case is still in stage `approval`, and its activity has no `Declined by approver` entry

#### Scenario: A second decline changes nothing

- **GIVEN** a staff user of tenant A with role `approver` is signed in, and the user declined tenant A's `SYN-F2-THIN` case, now in stage `declined`
- **WHEN** the user declines that case again
- **THEN** the response is a 409 problem, the case is still in stage `declined`, and its activity has one `Declined by approver` entry

#### Scenario: Another tenant's case returns 404 on decline

- **GIVEN** tenant B has a `SYN-F2-THIN` case in stage `approval` with a `decline` recommendation, and a staff user of tenant A with role `approver` is signed in
- **WHEN** the user declines tenant B's case
- **THEN** the response is a 404 problem, and tenant B's case is still in stage `approval`

## RENAMED Requirements

- FROM: `### Requirement: Approve and return on the approvals screen (LND-WF-004)`
- TO: `### Requirement: Approve, return and decline on the approvals screen (LND-WF-004)`

## MODIFIED Requirements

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

### Requirement: Approve, return and decline on the approvals screen (LND-WF-004)

For an approver, each row SHALL have a Return button, an Approve button unless the recommendation is `decline`, and a Decline button when the recommendation is `decline`. Decline SHALL open a dialog `Decline this application?` saying `The borrower sees a plain-language decline with reason codes and no internal scores.`, with Cancel, which closes it and changes nothing, and Decline, which declines the case. A success SHALL show `Approved. Offer sent to the borrower.`, `Returned to the officer.` or `Declined.` and drop the row. A refusal SHALL show its reason in an alert and keep the row.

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

## REMOVED Requirements

### Requirement: A decline recommendation cannot be approved (LND-WF-005)

**Reason**: An approver can now confirm a decline recommendation. The refusal to approve one moves into "Approver confirms a decline recommendation".
**Migration**: Use action `decline` on `POST /v1/cases/{id}/approval` to confirm a decline recommendation. `approve` on one is still a 422.
