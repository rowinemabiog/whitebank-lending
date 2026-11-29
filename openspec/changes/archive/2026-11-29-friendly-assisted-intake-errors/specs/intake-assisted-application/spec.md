# Spec Delta

## MODIFIED Requirements

### Requirement: New assisted application screen (LND-INT-005, LND-INT-002, LND-INT-006, LND-IH-008)

The staff `new-app` screen SHALL let `branch` and `officer` staff pick a synthetic customer, see the name, birth date, KYC status and deposit accounts pre-filled read-only from core with the provider mode as a badge, enter product, purpose, amount, tenor and declared income, tick three consents and submit. Success SHALL open the new case; a refusal SHALL show a message in the screen's own words, never the API's field names.

#### Scenario: Officer starts an F1 application from the staff app

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they open All applications, press "New assisted application", pick "Prime borrower: auto-approve", see `Synthetic Prime Borrower` and a "Simulated" badge, enter purpose `Home renovation`, amount 150000, tenor 24 and income 78000, tick the three consents and press "Submit application"
- **THEN** the case screen of `Synthetic Prime Borrower` opens with stage Offer and purpose `Home renovation`

#### Scenario: Thin-file customer opens a referred case

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they submit "Thin file: referred" from the new assisted application screen for amount 200000, tenor 36 and income 56000 with the three consents
- **THEN** the case screen of `Synthetic Thin-File Borrower` opens with stage Review

#### Scenario: Bureau outage customer opens a case in review

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they submit "Bureau outage: manual review" from the new assisted application screen for amount 100000, tenor 12 and income 60000 with the three consents
- **THEN** the case screen of `Synthetic Outage Borrower` opens with stage Review, and its decision shows the credit bureau as unavailable

#### Scenario: Submitting without consent shows the error

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they fill the new assisted application screen for "Prime borrower: auto-approve" without ticking any consent and press "Submit application"
- **THEN** the screen stays open and shows the alert "Tick every consent before submitting."

#### Scenario: Amount outside the product range shows the range in pesos

- **GIVEN** the seeded `officer` is signed in to the staff app
- **WHEN** they submit "Prime borrower: auto-approve" from the new assisted application screen for amount 500000.01, tenor 24 and income 78000 with the three consents
- **THEN** the screen stays open and shows the alert "Amount must be between ₱20,000 and ₱500,000."

#### Scenario: Approver sees no New assisted application button

- **GIVEN** the seeded `approver` is signed in to the staff app
- **WHEN** they open All applications
- **THEN** there is no "New assisted application" button
