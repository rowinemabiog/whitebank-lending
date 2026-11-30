## MODIFIED Requirements

### Requirement: Compliance lists escalations of their tenant (LND-CMP-005)

`GET /v1/compliance/aml-escalations` SHALL list the signed-in user's tenant's escalations, newest opening first. Each SHALL show its id, application id, display name, list type, matches, status, opening time, and the reviewer's display name and review time (none while open).

#### Scenario: Compliance lists the demo escalations

- **GIVEN** the demo seed has run, and the seeded user `compliance` is signed in
- **WHEN** the user lists escalations
- **THEN** the response is 200 and contains `Synthetic Applicant Six` with status `open` and no reviewer, before `Synthetic Applicant Seven` with status `exported`, reviewer `Diane Yu` and a review time

#### Scenario: Another tenant's escalations are never listed

- **GIVEN** tenant B has an escalation, and a staff user of tenant A with role `compliance` is signed in
- **WHEN** the user lists escalations, and reviews tenant B's escalation
- **THEN** the list does not contain tenant B's escalation, the review response is a 404 problem, and tenant B's escalation is still `open`

### Requirement: Review exports the escalation, simulated (LND-CMP-005)

`POST /v1/compliance/aml-escalations/{id}/review` SHALL set an `open` escalation of the signed-in user's tenant to `exported`, record the user's display name as reviewer and the current time as review time, and return the escalation. No export to an external AML system SHALL happen. An escalation that is already `exported` SHALL get a 409 problem and keep its reviewer and time. An unknown id, or another tenant's escalation, SHALL get a 404 problem.

#### Scenario: Review records status, reviewer and time

- **GIVEN** tenant A has an `open` escalation, and a staff user of tenant A with role `compliance` is signed in
- **WHEN** the user reviews that escalation
- **THEN** the response is 200 with status `exported`, the user's display name as reviewer and a review time no earlier than the request, and the user's escalation list shows the same

#### Scenario: Reviewing an exported escalation is refused

- **GIVEN** tenant A has an escalation that the signed-in `compliance` user of tenant A has reviewed
- **WHEN** the user reviews it again
- **THEN** the response is a 409 problem, and the escalation keeps its first reviewer and review time

#### Scenario: Unknown escalation returns 404

- **GIVEN** the seeded user `compliance` is signed in
- **WHEN** the user reviews an escalation id that does not exist
- **THEN** the response is a 404 problem

### Requirement: Demo escalations outside production (LND-CMP-005)

The demo seed SHALL give the Phase 1 tenant two synthetic escalations: `Synthetic Applicant Six` (`open`, match `OFAC SDN (simulated)`, `94% name match (synthetic)`) and `Synthetic Applicant Seven` (`exported`, reviewer `Diane Yu`, the seeded user `compliance`, match `UN sanctions list (simulated)`, `71% name match (synthetic)`). Running the seed again SHALL restore both to that state and SHALL NOT add escalations.

#### Scenario: Demo seed restores the demo escalations

- **GIVEN** the demo seed has run, and the seeded user `compliance` has reviewed `Synthetic Applicant Six`
- **WHEN** the demo seed runs again and the user lists escalations
- **THEN** the list contains each of `Synthetic Applicant Six` and `Synthetic Applicant Seven` exactly once, `Synthetic Applicant Six` is `open` with no reviewer, and `Synthetic Applicant Seven` is `exported` with reviewer `Diane Yu`

### Requirement: AML escalations screen (LND-CMP-005)

The staff `aml` screen ("AML escalations") SHALL list the signed-in user's tenant's escalations. Each row SHALL show the display name and application id, each match as its list name and summary, the status (Open, or Exported to AML system (simulated)), and for an exported escalation the reviewer's display name and review time. An open row SHALL have a "Mark reviewed and export" button that reviews the escalation. With no escalations the screen SHALL say "No AML escalations".

#### Scenario: AML escalations shows open and exported escalations

- **GIVEN** the demo seed has run, and the seeded user `compliance` is signed in
- **WHEN** they open AML escalations
- **THEN** the row for `Synthetic Applicant Six` shows `OFAC SDN (simulated)`, `94% name match (synthetic)`, Open and a "Mark reviewed and export" button, and the row for `Synthetic Applicant Seven` shows Exported to AML system (simulated) and `Diane Yu`, with no button

#### Scenario: Compliance marks an escalation reviewed and exported

- **GIVEN** the demo seed has run, and the seeded user `compliance` (Diane Yu) is signed in
- **WHEN** they open AML escalations and choose "Mark reviewed and export" on the row for `Synthetic Applicant Six`
- **THEN** that row shows Exported to AML system (simulated), `Diane Yu` and the review time, and has no button
