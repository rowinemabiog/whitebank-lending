## MODIFIED Requirements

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

## ADDED Requirements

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
