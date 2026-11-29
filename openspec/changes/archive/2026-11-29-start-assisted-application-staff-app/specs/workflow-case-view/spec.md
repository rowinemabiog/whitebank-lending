# Spec Delta

## MODIFIED Requirements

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

### Requirement: Case screen shows the case and its history (LND-WF-006)

The staff `case` screen SHALL open from an applicant on All applications and show, read-only: the applicant, product, amount, tenor, purpose when given, channel, submission time, CIF or "New to bank", the stage strip, and the activity history, newest first. Its only actions SHALL be the "Recommend decision" and "Request documents" buttons that an officer sees on a case in `review` with no open document request.

#### Scenario: History appears newest first

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** they open All applications, choose Closed and choose `Synthetic Applicant Five`
- **THEN** the activity history lists `Loan booked in core` first and `Application submitted from branch` last, six entries in all
