## MODIFIED Requirements

### Requirement: Case screen shows the case and its history (LND-WF-006)

The staff `case` screen SHALL open from an applicant on All applications and show, read-only: the applicant, product, amount, tenor, channel, submission time, CIF or "New to bank", the stage strip, and the activity history, newest first. Its only action SHALL be the "Recommend decision" button that an officer sees on a case in `review`.

#### Scenario: History appears newest first

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications, choose Closed and choose `Synthetic Applicant Five`
- **THEN** the activity history lists `Loan booked in core` first and `Application submitted from branch` last, six entries in all

### Requirement: Case detail includes the automated decision (LND-WF-006)

`GET /v1/cases/{id}` SHALL return the application's decision: outcome, rules outcome, decision time, rule set version, model version, score, grade, probability of default, the rule set version's score bands (decline below, approve from), each rule's id, kind, result and value, the triggers, each score reason's code, direction and staff text, the borrower reason codes and the recommended terms. Score reasons SHALL NOT carry borrower text. A case not yet decided SHALL return no decision.

#### Scenario: F1 case shows score 742 (A) and every rule passed

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case detail of `Synthetic Applicant Three`
- **THEN** the decision has outcome `approved`, score 742, grade A, probability of default `"0.018"`, model version `cold-start-v1`, rule set version 1, bands decline below 600 and approve from 700, every rule passed, no borrower reason codes, and recommended terms `"150000.00"` over 24 months at `"14.40"`
- **AND** each score reason has a staff text and no borrower text

#### Scenario: F6 case shows the knockout and is not scored

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case detail of `Synthetic Applicant Four`
- **THEN** the decision has outcome `declined`, no score, no grade, no recommended terms, the borrower reason code `POLICY_REQUIREMENTS_NOT_MET` only, and its `sanctions` knockout failed

### Requirement: Case screen shows the decision (LND-WF-006, LND-IH-008)

The `case` screen SHALL show a banner naming an auto-approval, a referral with its triggers, or an auto-decline with its failed knockouts; the decision summary (score on a scale with the rule set's bands, grade, probability of default, model, rule set, reasons, recommended terms), "Not scored" after a knockout, or "Not decided yet"; each policy rule result; and each check, badged "Simulated" or "Sandbox" when its provider mode is not live.

#### Scenario: The F1 case shows 742 (A), all rules passed and simulated badges

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant Three`
- **THEN** the case screen shows "Auto-approved", score 742 with grade A on a scale captioned `decline below 600 · refer 600–699 · approve 700+`, recommended terms ₱150,000 over 24 months at 14.40%, nine policy rules all passed, and five checks each with a "Simulated" badge

#### Scenario: The F6 case shows the knockout and Not scored, with no actions

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications, choose Closed and choose `Synthetic Applicant Four`
- **THEN** the case screen shows "Auto-declined" naming the sanctions rule, "Not scored", the sanctions rule failed, the AML check result `Match: OFAC SDN (simulated)`, and no buttons

#### Scenario: An undecided case says it is not decided yet

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant One`
- **THEN** the case screen shows "Not decided yet", Submitted as the current stage, and no rule or check results
