# ai-scoring-cold-start-scorecard Specification

## Purpose

Scoring an application for a tenant with no loan history (cold start): a score, grade, probability of default, recommended terms and explainable staff and borrower-safe reasons from bureau and application facts, with model version `cold-start-v1`. The points, grade cut-offs and probability-of-default formula are synthetic and need credit-risk sign-off before any live use.

## Requirements

### Requirement: Cold-start score without historical data (LND-AIS-004)

The system SHALL score an application from six facts only, with no historical loan data: the bureau score (300 to 850, or none), the bureau file depth (`full`, `thin` or `none`), debt-to-income as a ratio, the requested amount, the tenor in months and the months in current employment. The score SHALL be a whole number from 450 to 820, graded A at 740 or above, B at 700 or above, C at 600 or above, D at 560 or above, and E below 560.

#### Scenario: F1 prime facts score 742 grade A

- **GIVEN** the facts bureau score 780, file `full`, debt-to-income 0.15, requested amount 150000.00, tenor 24 months and 72 months in current employment
- **WHEN** a module scores them
- **THEN** the score is 742 and the grade is A, with model version `cold-start-v1`

#### Scenario: Thin file scores a lower grade with a limited credit history reason

- **GIVEN** the facts bureau score none, file `thin`, debt-to-income 0.11, requested amount 200000.00, tenor 36 months and 36 months in current employment
- **WHEN** a module scores them
- **THEN** the score is 610 and the grade is C
- **AND** the first reason is `LIMITED_CREDIT_HISTORY`, a negative reason whose borrower text is "Limited credit history"

### Requirement: Deterministic, versioned score (LND-AIS-004)

The same facts SHALL always give the same result, and every result SHALL carry the model version `cold-start-v1`.

#### Scenario: Same facts give the same result

- **GIVEN** the F1 prime facts
- **WHEN** a module scores them twice
- **THEN** both results are identical, including score, grade, probability of default, recommended terms, reasons and model version `cold-start-v1`

### Requirement: Score result with probability of default and recommended terms (LND-AIS-001)

The system SHALL return with every score a probability of default, an exact decimal fraction equal to `max(0.006, round((900 − score) / 9) / 1000)`, and recommended terms. The recommended amount SHALL be the requested amount times 1 for grade A, 0.8 for B and 0.5 for C, rounded down to a whole thousand pesos, so it is never above the request; the recommended tenor SHALL be the requested tenor.

#### Scenario: F1 prime facts recommend the full request

- **GIVEN** the F1 prime facts
- **WHEN** a module scores them
- **THEN** the probability of default is 0.018
- **AND** the recommended terms are amount 150000.00 over 24 months

#### Scenario: Grade C recommends half the request

- **GIVEN** the thin-file facts with requested amount 200000.00 and tenor 36 months
- **WHEN** a module scores them
- **THEN** the recommended terms are amount 100000.00 over 36 months, which is below the requested amount

### Requirement: No recommended terms below grade C or for a zero amount (LND-AIS-001)

Grades D and E, and any request whose recommended amount rounds down to zero, SHALL have no recommended terms.

#### Scenario: Request below a thousand pesos has no recommended terms

- **GIVEN** the F1 prime facts with requested amount 800.00
- **WHEN** a module scores them
- **THEN** the grade is A and there are no recommended terms

#### Scenario: Grade E has no recommended terms

- **GIVEN** the facts bureau score 400, file `full`, debt-to-income 0.55, requested amount 50000.00, tenor 48 months and 6 months in current employment
- **WHEN** a module scores them
- **THEN** the score is 450, the grade is E and there are no recommended terms

### Requirement: Invalid scoring input is rejected by name (LND-AIS-001)

The system SHALL reject a missing or invalid fact with an invalid scoring input error that names it.

#### Scenario: Missing fact fails with an error naming it

- **GIVEN** the F1 prime facts without debt-to-income
- **WHEN** a module scores them
- **THEN** scoring fails with an invalid scoring input error whose message names `debtToIncome`

### Requirement: Explainable reasons for staff and borrowers (LND-AIS-003)

The system SHALL return with every score up to three reasons, taken from the facts that moved the score most, ranked by how far each moved it. Each reason SHALL have a code, a direction (positive or negative), plain-language staff text and borrower-safe text. Borrower text SHALL contain no fact name, no reason code and no number.

#### Scenario: F1 prime facts give three positive reasons

- **GIVEN** the F1 prime facts
- **WHEN** a module scores them
- **THEN** the reasons are, in order, `STRONG_CREDIT_RECORD`, `LOW_DEBT_TO_INCOME` and `STABLE_EMPLOYMENT`, all positive
- **AND** each has staff text and borrower text

#### Scenario: Borrower text contains no feature names

- **GIVEN** the F1 prime, thin-file and grade E facts
- **WHEN** a module scores each of them
- **THEN** no borrower text contains a fact name (`bureauScore`, `bureauFile`, `debtToIncome`, `requestedAmount`, `tenorMonths`, `employmentMonths`), a reason code or a digit
