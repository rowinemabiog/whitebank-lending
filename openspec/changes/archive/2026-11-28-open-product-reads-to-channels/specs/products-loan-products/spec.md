## MODIFIED Requirements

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

## ADDED Requirements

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
