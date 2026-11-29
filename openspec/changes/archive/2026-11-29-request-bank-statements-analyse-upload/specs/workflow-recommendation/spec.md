## MODIFIED Requirements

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

### Requirement: Only officers can recommend from the case screen (LND-WF-006)

Only an officer on a case in `review` with no open document request SHALL see the "Recommend decision" button. On a case in `approval`, the Next action card SHALL show the latest recommendation read-only. While a document request is open, it SHALL show the waiting message of the document request. Otherwise it SHALL say `No action for your role at this stage.`

#### Scenario: An approver sees no recommend form

- **GIVEN** the demo seed has run, and the seeded user `approver` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant Two`
- **THEN** the case screen shows Review as the current stage, no "Recommend decision" button, and `No action for your role at this stage.` in the Next action card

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
