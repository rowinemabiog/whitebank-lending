# documents-simulated-borrower Specification

## Purpose

Staff playing the borrower's part of a case from the staff app, outside production only, so F1 and F2 can be demoed end to end without the WhiteBank borrower apps. Branch, officer and approver staff can simulate the statement upload, the offer acceptance and the signature. Each runs through the same services as the channel endpoints and is labelled as simulated in the case history. Case detail reports which step applies, and the `case` screen shows a "Borrower side · simulated" card for it. Simulation follows the simulated sign-in gate.

## Requirements

### Requirement: Staff simulate the borrower's statement upload (LND-WF-006)

`POST /v1/cases/{id}/simulated-borrower-action` with action `upload-statements` SHALL upload, as the case's borrower, three synthetic PDF bank statements that ship with the system. The upload SHALL follow the channel upload's rules: it closes the open request, stores the files and the statement analysis, and keeps the case in `review`. On success the response SHALL be 204 with no body.

#### Scenario: Officer simulates the borrower's upload

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F2-THIN` case is in stage `review` with an open bank statement request
- **WHEN** the user posts action `upload-statements` for that case
- **THEN** the response is 204
- **AND** the request is fulfilled, the case's documents list three PDF uploads, and the statement analysis is `analysed` with average monthly salary credit `54800.00` and provider mode `simulated`
- **AND** the case is still in stage `review`

### Requirement: Staff simulate the borrower accepting the offer (LND-WF-006)

Action `accept-offer` SHALL accept the case's offer as its borrower, following the channel acceptance's rules. The disclosure SHALL be acknowledged and its version SHALL be the offer's current one. The acceptance channel SHALL be the case's channel when that is `mobile` or `web`, and `mobile` otherwise. On success the response SHALL be 204, and `OfferAccepted` SHALL move the case to `documentation` as it does for a channel acceptance.

#### Scenario: Approver simulates the borrower accepting the offer

- **GIVEN** a staff user of tenant A with role `approver` is signed in, and tenant A's case submitted from `mobile` is in stage `offer` with a quoted offer
- **WHEN** the user posts action `accept-offer` for that case
- **THEN** the response is 204
- **AND** the offer is accepted with channel `mobile` and disclosure version `TIL-PH-2026.1`
- **AND** the case reaches stage `documentation`

### Requirement: Staff simulate the borrower signing (LND-WF-006)

Action `sign` SHALL sign the case's loan documents as its borrower, following the channel signature's rules. On success the response SHALL be 204, the signature certificate SHALL be stored with its provider mode, and `AgreementSigned` SHALL move the case to `booking`.

#### Scenario: Approver simulates the borrower signing

- **GIVEN** a staff user of tenant A with role `approver` is signed in, and tenant A's case is in stage `documentation` after its offer was accepted
- **WHEN** the user posts action `sign` for that case
- **THEN** the response is 204
- **AND** the case's documents carry a certificate with provider mode `simulated`
- **AND** the case reaches stage `booking`

### Requirement: An action applies only in its case state (LND-WF-006)

`upload-statements` SHALL apply only to a case in `review` with an open request, `accept-offer` only to a case in `offer` whose offer exists and is not yet accepted, and `sign` only to a case in `documentation` whose documents are not yet signed. Any other action on a case SHALL get a 409 problem and change nothing. An unknown action SHALL get a 422 problem.

#### Scenario: An action that does not apply returns 409

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a case in stage `approval`
- **WHEN** the user posts each of `upload-statements`, `accept-offer` and `sign` for that case
- **THEN** each response is a 409 problem
- **AND** the case is still in stage `approval` and its history has no new entry

#### Scenario: An unknown action returns 422

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A has a case in stage `review` with an open request
- **WHEN** the user posts action `withdraw` for that case
- **THEN** the response is a 422 problem, and the request is still open

### Requirement: Simulation runs only outside production with simulated identity (LND-IH-008)

The endpoint SHALL be available only when the identity mode is `simulated` and `NODE_ENV` is not `production`, the same condition as simulated sign-in. Otherwise it SHALL answer a 404 problem for every case and action, and case detail SHALL report no simulated action.

#### Scenario: In production the endpoint returns 404 and no action is offered

- **GIVEN** a staff user of tenant A with role `officer` is signed in, tenant A has a case in stage `review` with an open request, and `NODE_ENV` is `production`
- **WHEN** the user posts action `upload-statements` for that case, then reads the case
- **THEN** the post gets a 404 problem, and the request is still open
- **AND** the case's `simulatedBorrowerAction` is null

#### Scenario: Without simulated identity the endpoint returns 404

- **GIVEN** a staff user of tenant A with role `officer` is signed in, tenant A has a case in stage `review` with an open request, and the identity mode is not `simulated`
- **WHEN** the user posts action `upload-statements` for that case
- **THEN** the response is a 404 problem, and the request is still open

### Requirement: Branch, officer and approver simulate on their own tenant's cases (LND-WF-006)

Only staff with role `branch`, `officer` or `approver` SHALL post a simulated borrower action. Any other role, including `compliance`, SHALL get a 403 problem. A case of another tenant, or an unknown case, SHALL get a 404 problem and change nothing.

#### Scenario: Compliance cannot simulate

- **GIVEN** a staff user of tenant A with only role `compliance` is signed in, and tenant A has a case in stage `review` with an open request
- **WHEN** the user posts action `upload-statements` for that case
- **THEN** the response is a 403 problem, and the request is still open

#### Scenario: Another tenant's case returns 404

- **GIVEN** a staff user of tenant B with role `officer` is signed in, and tenant A has a case in stage `review` with an open request
- **WHEN** the user posts action `upload-statements` for tenant A's case
- **THEN** the response is a 404 problem, and tenant A's request is still open

### Requirement: The case history labels each simulated step (LND-IH-008)

Each successful simulated action SHALL add a case-history entry with the borrower's display name as actor, whose text ends with `· simulated by <staff display name>`. A simulated upload's entry SHALL replace the channel's `Uploaded bank statements in the app`. The system's own entries for the same steps SHALL be unchanged.

#### Scenario: The history shows each simulated step labelled as simulated

- **GIVEN** staff of tenant A with roles `officer` and `approver` are signed in, and tenant A's `SYN-F2-THIN` case has an open request
- **WHEN** the officer simulates the upload, and, once the case reaches `offer`, the approver simulates the acceptance and then the signature
- **THEN** the case history has, with the borrower as actor, `Uploaded bank statements · simulated by` the officer's name, then `Accepted the offer and acknowledged the disclosure statement · simulated by` and `E-signed the loan documents · simulated by` the approver's name
- **AND** it still has the System entries `Bank statements analysed`, `Offer accepted` and `Agreement signed`
- **AND** it has no entry `Uploaded bank statements in the app`

### Requirement: Case detail reports the applicable simulated action (LND-WF-006)

`GET /v1/cases/{id}` SHALL include `simulatedBorrowerAction`: `upload-statements` for a case in `review` with an open request, `accept-offer` for a case in `offer`, `sign` for a case in `documentation`, and null otherwise or when simulation is unavailable.

#### Scenario: The simulated action follows the case's state

- **GIVEN** a staff user of tenant A with role `officer` is signed in, and tenant A's `SYN-F2-THIN` case is in stage `review` with no open request
- **WHEN** the user reads the case before and after requesting bank statements
- **THEN** `simulatedBorrowerAction` is null before the request and `upload-statements` after it

### Requirement: Borrower side card on the case screen (LND-WF-006, LND-IH-008)

The staff `case` screen SHALL show a card titled "Borrower side · simulated" when the case reports a simulated action and the user holds `branch`, `officer` or `approver`. The card SHALL say what the borrower does and hold a "Simulate borrower action" button that runs the action and reloads the case. A refusal SHALL show its message in the card. With no simulated action, the card SHALL not show.

#### Scenario: Officer simulates the upload from the case screen

- **GIVEN** the seeded `officer` is signed in to the staff app, and a `SYN-F2-THIN` case is in stage `review` with an open request
- **WHEN** the officer opens the case, sees "The borrower uploads the requested bank statements in the WhiteBank app." in the "Borrower side · simulated" card, and presses "Simulate borrower action"
- **THEN** the card is gone, the statement analysis card shows the salary credit, and the history shows "Uploaded bank statements · simulated by" the officer's name

#### Scenario: Approver simulates acceptance and signing from the case screen

- **GIVEN** the seeded `approver` is signed in to the staff app, and a case is in stage `offer`
- **WHEN** the approver opens the case, presses "Simulate borrower action" in the card, waits for the card's signing text, and presses it again
- **THEN** the case reaches stage `booking`, the card is gone, and the documents card shows the documents as signed

#### Scenario: The card is hidden when no action applies

- **GIVEN** the seeded `officer` is signed in to the staff app, and a case is in stage `review` with no open request
- **WHEN** the officer opens the case
- **THEN** no "Borrower side · simulated" card is shown

### Requirement: F2 runs through the staff API (LND-WF-006)

With simulation available, F2 SHALL run from referral to disbursement through staff routes only, with no channel call after submission.

#### Scenario: F2 runs end to end with simulated borrower steps

- **GIVEN** tenant A's `SYN-F2-THIN` application for 200000.00 over 36 months was referred, and staff of tenant A with roles `officer`, `approver`, `ops` and `opssup` are signed in
- **WHEN** the officer requests bank statements and simulates the upload, recommends a counter-offer of 120000.00 over 36 months with reason code `VERIFIED_INCOME`, the approver approves it and simulates the acceptance and the signature, and ops books the loan and the checker approves the booking
- **THEN** the case reaches stage `disbursed`
