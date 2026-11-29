# Spec Delta

## ADDED Requirements

### Requirement: Loan purpose (LND-INT-001, LND-INT-005)

A submission MAY carry a free-text loan purpose of 1 to 200 characters after trimming. The system SHALL store it and show it on the application read; an application submitted without one SHALL show no purpose. A purpose that is empty after trimming, longer than 200 characters or not a string SHALL get 400 problem details naming `purpose`.

#### Scenario: Purpose is stored and read back

- **GIVEN** a channel client of this tenant acts for customer reference `SYN-CUST-001`
- **WHEN** the client submits an otherwise valid application with purpose `  Debt consolidation  `, then reads it
- **THEN** the submission is 201, and both it and the read show purpose `Debt consolidation`

#### Scenario: Purpose over 200 characters is rejected

- **GIVEN** a channel client of this tenant
- **WHEN** the client submits an otherwise valid application with a purpose of 201 characters
- **THEN** the response is 400 problem details whose errors name `purpose`, and no application is stored
