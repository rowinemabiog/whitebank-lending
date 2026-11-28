# platform-domain-events Specification

## Purpose

How lending modules hand work to each other: domain events published by one module and received by others in the same process, with subscriber failures contained, and lint that keeps each module's internals private.

## Requirements

### Requirement: Event delivery between modules (LND-NFR-016)

The system SHALL deliver each published domain event to every subscriber of that event name, in any module. A delivered event SHALL carry the id given to the publisher, the event name, the publisher's tenant id, the time it occurred and the payload exactly as published. Delivery is in-process and at most once.

#### Scenario: Subscriber in another module receives the payload

- **GIVEN** the API is booted with one module that publishes `ApplicationSubmitted` and a second module that subscribes to it
- **WHEN** the first module publishes `ApplicationSubmitted` for tenant A with a synthetic applicant payload
- **THEN** the subscriber in the second module receives exactly one event with the id returned to the publisher, name `ApplicationSubmitted`, tenant A and a payload equal to the one published

#### Scenario: Every subscriber receives the event

- **GIVEN** the API is booted with two subscribers to `DecisionMade` in different modules
- **WHEN** a module publishes `DecisionMade`
- **THEN** both subscribers receive the event

#### Scenario: Subscriber receives the publisher's tenant

- **GIVEN** the API is booted with a subscriber to `ApplicationSubmitted`
- **WHEN** a module publishes one `ApplicationSubmitted` for tenant A and then one for tenant B
- **THEN** the subscriber receives two events, the first with tenant A and the second with tenant B, and neither event carries the other's tenant id or payload

### Requirement: Subscriber failure isolation (LND-NFR-005)

The system SHALL return control to the publisher before any subscriber runs. A subscriber that throws or rejects SHALL NOT affect other subscribers of the same event or the publisher's result, including its HTTP response. Each failure SHALL be logged at error level with the event id, event name and subscriber name, and SHALL NOT log the payload, the error message or any personal data.

#### Scenario: Throwing subscriber does not affect other subscribers

- **GIVEN** the API is booted with two subscribers to `ApplicationSubmitted`, the first of which throws
- **WHEN** a module publishes `ApplicationSubmitted`
- **THEN** the second subscriber still receives the event

#### Scenario: Throwing subscriber does not affect the publisher's response

- **GIVEN** the API is booted with an endpoint that publishes `ApplicationSubmitted` and returns 201, and a subscriber that rejects
- **WHEN** a client calls that endpoint
- **THEN** the response is 201 with the endpoint's body

#### Scenario: Slow subscriber does not delay the publisher

- **GIVEN** the API is booted with a subscriber to `ApplicationSubmitted` that never settles
- **WHEN** a module publishes `ApplicationSubmitted`
- **THEN** publishing returns the event id without waiting for the subscriber

#### Scenario: Subscriber failure is logged without personal data

- **GIVEN** the API is booted with a subscriber that throws an error whose message contains the applicant's display name
- **WHEN** a module publishes `ApplicationSubmitted` with display name `Synthetic Applicant One` and birth date `1990-01-01`
- **THEN** one error is logged that contains the event id, `ApplicationSubmitted` and the subscriber's name, and no log line contains `Synthetic Applicant One` or `1990-01-01`

### Requirement: Module boundary enforcement (LND-NFR-016)

`pnpm lint` SHALL fail when a file in one API module imports anything from another module other than that module's `index.ts`, or when shared code (`src/common`) imports any module. It SHALL pass when a module imports its own files, shared code, or another module's `index.ts`.

#### Scenario: Deep import of another module's entity fails lint

- **GIVEN** a file in the `integration-hub` module
- **WHEN** it imports `platform/holiday.entity` and lint runs
- **THEN** lint reports a module boundary error for that import

#### Scenario: Import of another module's index passes lint

- **GIVEN** a file in the `integration-hub` module
- **WHEN** it imports `platform` (its `index.ts`), its own files and `common/money`, and lint runs
- **THEN** lint reports no module boundary error

#### Scenario: Shared code importing a module fails lint

- **GIVEN** a file in `src/common`
- **WHEN** it imports `integration-hub` (its `index.ts`) and lint runs
- **THEN** lint reports a module boundary error for that import
