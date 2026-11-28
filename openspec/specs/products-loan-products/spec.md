# products-loan-products Specification

## Purpose

Published, versioned loan products per tenant: the core product each one references, its amount and tenor ranges, per-grade pricing, fee, auto-approval limit and automation setting. Intake, decisioning and offers read them, and each application stays pinned to the version it started on.

## Requirements

### Requirement: Published loan products reference a core product (LND-PC-001)

The system SHALL keep, per tenant, immutable product versions (code and version from 1), each with a name, a core banking product code and an automation setting (`off`, `shadow` or `live`). The system SHALL list the latest version of each of the caller's tenant's products, ordered by code. Any staff role MAY read products; channel clients MAY read them too (see "Channel clients read published products"). A request without a valid staff or channel token SHALL get a 401 problem.

#### Scenario: Product list returns the seeded personal loan

- **GIVEN** the demo seed has run, and a staff user of the Phase 1 tenant is signed in
- **WHEN** the user lists products
- **THEN** the response is 200 and contains `PL` version 1 with name "Personal loan", core product `SIM-PL`, automation `live`, amounts 20000.00 to 500000.00, tenor 6 to 36 months, fee 1500.00, auto-approval limit 300000.00, and rates A 14.40, B 16.80, C 19.20, D 21.60 and E 24.00, with every amount, the fee and every rate as a decimal string

#### Scenario: Another tenant's products are never listed

- **GIVEN** another tenant has a published product `XL`, and a staff user of a tenant that has product `PL` only is signed in
- **WHEN** the user lists products
- **THEN** the response is 200 and contains `PL` and not `XL`

#### Scenario: Unauthenticated product request is refused

- **GIVEN** the Phase 1 tenant has product `PL`
- **WHEN** a client lists products without a token, and asks for `PL` without a token
- **THEN** both responses are 401 problem details

### Requirement: Demo product seed outside production (LND-PC-001)

The system SHALL provide a demo seed, run separately from schema migrations, that gives the Phase 1 tenant the synthetic product `PL` version 1 ("Personal loan", core product `SIM-PL`, automation `live`). Running the seed again SHALL change nothing. The seed SHALL refuse to run in production and write nothing there; schema migrations SHALL create no products.

#### Scenario: Demo seed runs again without duplicates

- **GIVEN** the demo seed has run, and a staff user of the Phase 1 tenant is signed in
- **WHEN** the demo seed runs again and the user lists products
- **THEN** the list contains exactly one `PL`, version 1, with the same terms as before

#### Scenario: Demo seed is refused in production

- **GIVEN** the deployment is production
- **WHEN** the demo seed runs
- **THEN** it fails with an error saying it is refused in production, and no product is written

### Requirement: Product amounts, tenors, pricing and fee (LND-PC-002)

Each product version SHALL carry an amount range, a tenor range in whole months, a nominal annual rate in percent for each risk grade A to E, one fixed fee and an auto-approval limit. Amounts, the fee and the limit SHALL be decimal strings with 2 decimals; rates SHALL be decimal strings with at least 2 decimals and no lost precision. The system SHALL return a product of the caller's tenant by code, or a 404 problem when the tenant has no such code.

#### Scenario: Product is read by code

- **GIVEN** a staff user of the Phase 1 tenant is signed in
- **WHEN** the user asks for product `PL`
- **THEN** the response is 200 with the same `PL` version 1 terms as in the product list

#### Scenario: Unknown product code returns 404

- **GIVEN** a staff user of the Phase 1 tenant is signed in, and the tenant has no product `ZZ`
- **WHEN** the user asks for product `ZZ`
- **THEN** the response is a 404 problem details response

#### Scenario: Another tenant's product code returns 404

- **GIVEN** another tenant has a published product `XL`, and a staff user of a tenant without `XL` is signed in
- **WHEN** the user asks for product `XL`
- **THEN** the response is a 404 problem details response

### Requirement: Applications stay pinned to their product version (LND-PC-006)

When a newer version of a product is published, the system SHALL serve the newer version as the product's published version, and SHALL still return any earlier version of that product, unchanged, to modules that ask for it by code and version number, so an in-flight application keeps the terms it started on. A lookup by version SHALL find only the caller's tenant's versions.

#### Scenario: Newer version becomes the published version

- **GIVEN** a tenant has product `PL` versions 1 and 2, and a staff user of that tenant is signed in
- **WHEN** the user asks for product `PL`, and lists products
- **THEN** both responses show `PL` version 2 only

#### Scenario: Pinned version stays readable after a newer version is published

- **GIVEN** a tenant has product `PL` version 1 with a grade A rate of 14.40, and version 2 with a grade A rate of 13.90
- **WHEN** another module asks the products service for that tenant's `PL` version 1
- **THEN** it gets version 1 with the grade A rate 14.40

#### Scenario: Another tenant's pinned version is not returned

- **GIVEN** another tenant has product `XL` version 1, and the requesting tenant has no `XL`
- **WHEN** another module asks the products service for the requesting tenant's `XL` version 1
- **THEN** it gets no product

### Requirement: Channel clients read published products (LND-INT-001)

A channel client SHALL be able to list products and read a product by code with the same results a staff user of its tenant gets, scoped to the channel client's tenant, including a 404 problem for a code that tenant does not have. A channel request SHALL carry a customer reference, as every channel request does. The response SHALL leave out the core product code, the automation setting and the auto-approval limit.

#### Scenario: Channel client lists only its tenant's products

- **GIVEN** the demo seed has run, another tenant has a published product `XL`, and a channel client of the Phase 1 tenant holds a valid token
- **WHEN** the client lists products with customer reference `CUST-0001`
- **THEN** the response is 200 and contains `PL` and not `XL`, and `PL` shows version 1, name "Personal loan", amounts 20000.00 to 500000.00, tenor 6 to 36 months, fee 1500.00 and rates A 14.40, B 16.80, C 19.20, D 21.60 and E 24.00, with no core product, automation or auto-approval limit

#### Scenario: Channel client reads a product by code

- **GIVEN** the demo seed has run, and a channel client of the Phase 1 tenant holds a valid token
- **WHEN** the client asks for product `PL` with customer reference `CUST-0001`
- **THEN** the response is 200 with the same `PL` version 1 terms as in the channel product list, with no core product, automation or auto-approval limit

#### Scenario: Another tenant's client gets 404 for a product code it does not have

- **GIVEN** the Phase 1 tenant has product `PL`, and a channel client of another tenant without `PL` holds a valid token
- **WHEN** the client asks for product `PL` with customer reference `CUST-0001`
- **THEN** the response is a 404 problem details response

#### Scenario: Channel product request without customer reference is refused

- **GIVEN** a channel client of the Phase 1 tenant holds a valid token
- **WHEN** the client lists products with that token and no customer reference
- **THEN** the response is 400 problem details
