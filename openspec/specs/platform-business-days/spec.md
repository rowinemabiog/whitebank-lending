# platform-business-days Specification

## Purpose

Business-day arithmetic over each tenant's holiday calendar, so that SLAs and due dates across lending fall on days the bank is open.

## Requirements

### Requirement: Business day after a date (LND-PLT-005)

The system SHALL return, for a start date `from` and a count `days` from 1 to 365, the date that is the `days`-th business day strictly after `from`. A business day is a Monday to Friday that is not a holiday of the requesting tenant. Holidays of other tenants SHALL NOT affect the result. Dates are calendar dates (`YYYY-MM-DD`) with no time of day.

#### Scenario: Weekend is skipped

- **GIVEN** the requesting tenant's holidays are loaded for 2026 and none falls between 2026-03-06 and 2026-03-10
- **WHEN** a client asks for the business day 1 day after Friday 2026-03-06
- **THEN** the response is 200 with date 2026-03-09 (Monday)

#### Scenario: Holiday is skipped

- **GIVEN** the requesting tenant has a holiday on Monday 2026-03-09
- **WHEN** a client asks for the business day 1 day after Friday 2026-03-06
- **THEN** the response is 200 with date 2026-03-10 (Tuesday)

#### Scenario: Another tenant's holiday is ignored

- **GIVEN** another tenant has a holiday on Monday 2026-03-09, and the requesting tenant's holidays are loaded for 2026 with none on that date
- **WHEN** a client asks for the business day 1 day after Friday 2026-03-06
- **THEN** the response is 200 with date 2026-03-09 (Monday)

#### Scenario: Several business days are counted

- **GIVEN** the requesting tenant's holidays are loaded for 2026 and none falls between 2026-03-05 and 2026-03-10
- **WHEN** a client asks for the business day 3 days after Thursday 2026-03-05
- **THEN** the response is 200 with date 2026-03-10 (Tuesday)

### Requirement: Roll forward to a business day (LND-PLT-005)

The system SHALL return, for a start date `from` and `days` equal to 0, `from` itself when it is a business day of the requesting tenant, and otherwise the first business day after `from`.

#### Scenario: Zero days on a business day returns the same day

- **GIVEN** the requesting tenant's holidays are loaded for 2026 and Friday 2026-03-06 is not one of them
- **WHEN** a client asks for the business day 0 days after Friday 2026-03-06
- **THEN** the response is 200 with date 2026-03-06

#### Scenario: Zero days on a non-business day rolls forward

- **GIVEN** the requesting tenant's holidays are loaded for 2026 and Monday 2026-03-09 is not one of them
- **WHEN** a client asks for the business day 0 days after Saturday 2026-03-07
- **THEN** the response is 200 with date 2026-03-09 (Monday)

### Requirement: Calendar coverage is required (LND-PLT-005)

The system SHALL reject a request whose calculation passes through a calendar year in which the requesting tenant has no holidays, rather than return a date that may fall on an unknown holiday. The rejection is a 422 problem details response that names the missing year.

#### Scenario: Year without a loaded calendar is rejected

- **GIVEN** the requesting tenant has holidays in 2026 and none in 2027
- **WHEN** a client asks for the business day 5 days after Monday 2026-12-28
- **THEN** the response is 422 problem details whose detail names 2027

#### Scenario: Another tenant's calendar does not count as loaded

- **GIVEN** the requesting tenant has holidays in 2026 and none in 2027, and another tenant has holidays in 2027
- **WHEN** a client asks for the business day 5 days after Monday 2026-12-28
- **THEN** the response is 422 problem details whose detail names 2027

### Requirement: Invalid requests are rejected (LND-PLT-005)

The system SHALL reject a request whose `from` is missing or not a valid calendar date in `YYYY-MM-DD` form, or whose `days` is missing or not an integer from 0 to 365, with a 400 problem details response.

#### Scenario: Invalid date is rejected

- **GIVEN** the requesting tenant's holidays are loaded for 2026
- **WHEN** a client asks for the business day 1 day after 2026-02-30, or after 2026-03-06T10:00:00+08:00, or gives no `from`
- **THEN** each response is 400 problem details

#### Scenario: Invalid days is rejected

- **GIVEN** the requesting tenant's holidays are loaded for 2026
- **WHEN** a client asks for the business day -1 days, 366 days, or 1.5 days after Friday 2026-03-06, or gives no `days`
- **THEN** each response is 400 problem details
