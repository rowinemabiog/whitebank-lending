# workflow-case-view Specification

## Purpose

One read-only view of everything known about a case: the application, the automated decision with its rule results, score, reasons and recommended terms, each check labelled with its provider mode so simulated and sandbox results are never mistaken for real ones, and the activity history. Staff in the applications roles reach it through `GET /v1/cases/{id}` and the staff `case` screen; the demo seed provides an auto-approved (F1) and a knockout-declined (F6) case.

## Requirements

### Requirement: Case detail includes the application (LND-WF-006)

`GET /v1/cases/{id}` SHALL return, next to the case and its activity, the case's application with its customer reference, declared monthly income, loan purpose (none when not given), core CIF (none for an applicant who is new to the bank) and each consent's type, terms version and time. It SHALL NOT return the applicant's birth date, full name or disbursement account. A case whose application the tenant does not hold SHALL return no application.

#### Scenario: F1 case detail shows the application

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case detail of `Synthetic Applicant Three`
- **THEN** the application has customer reference `SYN-F1-PRIME`, declared monthly income `"78000.00"`, CIF `SYN-F1-PRIME` and the consents `credit_check`, `data_processing` and `terms`
- **AND** the response contains no birth date and no disbursement account

#### Scenario: Case detail shows the loan purpose

- **GIVEN** the demo seed has run, the seeded user `officer` is signed in, and they submitted an assisted application for CIF `SYN-F1-PRIME` with purpose `Home renovation`
- **WHEN** the user opens that application's case detail
- **THEN** the application has purpose `Home renovation`

#### Scenario: Case without an application returns no application

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case detail of `Synthetic Applicant One`
- **THEN** the response is 200 with the case and its activity, no application and no decision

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

### Requirement: Checks carry their provider mode (LND-IH-008)

The decision SHALL list the credit bureau, KYC, AML, fraud and income verification checks, each with its provider mode and a short result, or, when the provider was unavailable, its configured provider mode, no result and the unavailable reason. An unavailable check in a decision recorded before provider modes were kept for unavailable checks SHALL have no provider mode.

#### Scenario: F1 checks are labelled simulated

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case detail of `Synthetic Applicant Three`
- **THEN** the five checks each have provider mode `simulated`, with results `Full file · score 780`, `Pass`, `Clear`, `Low risk` and `Verified`

#### Scenario: Unavailable checks show their reason

- **GIVEN** a staff user of tenant A with role `officer` is signed in, every provider is configured `simulated`, and tenant A's `SYN-OUTAGE` application has been decided
- **WHEN** the user opens that case's detail
- **THEN** each of the five checks has provider mode `simulated`, no result and the unavailable reason `outage`

### Requirement: Case view is limited to the applications roles and the user's tenant (LND-WF-006)

Only roles `branch`, `officer`, `approver` and `compliance` SHALL read the case view; any other role SHALL get a 403 problem. Another tenant's case SHALL get a 404 problem and disclose none of its application or decision.

#### Scenario: A role without access gets 403 on the case view

- **GIVEN** the demo seed has run, and the seeded user `ops` is signed in
- **WHEN** the user asks for the case detail of `Synthetic Applicant Three`
- **THEN** the response is a 403 problem

#### Scenario: Another tenant's case view returns 404

- **GIVEN** tenant B has a decided case, and a staff user of tenant A with role `officer` is signed in
- **WHEN** the user asks for tenant B's case detail
- **THEN** the response is a 404 problem

### Requirement: Decided demo cases (LND-WF-006)

Outside production, the demo seed SHALL submit `Synthetic Applicant Three` as the F1 persona `SYN-F1-PRIME` (CIF `SYN-F1-PRIME`, aged 31, ₱150,000 over 24 months, declared monthly income ₱78,000, mobile) and `Synthetic Applicant Four` as the F6 persona `SYN-F6-SANCTIONS` (new to the bank, aged 52, ₱50,000 over 12 months, web), and let the automated decision run, so Three ends in `offer` and Four in `declined`. Running the seed again SHALL submit neither again.

#### Scenario: Demo seed runs again without a second decided case

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the demo seed runs again and the user lists cases with status `all`
- **THEN** `Synthetic Applicant Three` appears once in stage `offer` and `Synthetic Applicant Four` once in stage `declined`, each with a decision

### Requirement: Case screen shows the case and its history (LND-WF-006)

The staff `case` screen SHALL open from an applicant on All applications and show, read-only: the applicant, product, amount, tenor, purpose when given, channel, submission time, CIF or "New to bank", the stage strip, and the activity history, newest first. Its only actions SHALL be the "Recommend decision" and "Request documents" buttons that an officer sees on a case in `review` with no open document request.

#### Scenario: History appears newest first

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications, choose Closed and choose `Synthetic Applicant Five`
- **THEN** the activity history lists `Loan booked in core` first and `Application submitted from branch` last, six entries in all

### Requirement: Case screen shows the decision (LND-WF-006, LND-IH-008)

The `case` screen SHALL show a banner naming an auto-approval, a referral with its triggers, or an auto-decline with its failed knockouts; the decision summary (score on a scale with the rule set's bands, grade, probability of default, model, rule set, reasons, recommended terms), "Not scored" after a knockout, or "Not decided yet"; each policy rule result; and each check, available or not, badged "Simulated" or "Sandbox" when its provider mode is not live.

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

#### Scenario: An outage case badges its unavailable checks Simulated

- **GIVEN** the demo seed has run, an application for `SYN-OUTAGE` was submitted and decided, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose that applicant
- **THEN** the credit bureau check row shows a "Simulated" badge and `Unavailable (outage)`

### Requirement: Case screen shows the offered terms (LND-WF-006)

Once the case has offered terms, the `case` screen header SHALL show the offered amount and tenor, followed by "requested" and the requested amount (and requested tenor when it differs) when they differ from the request. Before an offer, it SHALL show the requested amount and tenor labelled "Requested".

#### Scenario: The case header shows a counter-offer's terms and the request

- **GIVEN** the demo seed has run, an F2 application for ₱200,000 over 36 months was referred, the officer recommended a counter-offer of ₱120,000 over 36 months, the approver approved it, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose that applicant
- **THEN** the case header shows `₱120,000 over 36 months · requested ₱200,000`

#### Scenario: A case before an offer shows its requested terms

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant One`
- **THEN** the case header shows `Requested ₱150,000 over 24 months`

#### Scenario: An offer equal to the request shows no requested text

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications and choose `Synthetic Applicant Three`
- **THEN** the case header shows `₱150,000 over 24 months` and no `requested` text
