# platform-channel-access Specification

## Purpose

Lets the WhiteBank mobile and web apps call channel routes with OAuth 2.0 client credentials, keeps channel and staff callers on their own routes, and scopes every channel request to the client's tenant and the borrower the app names.

## Requirements

### Requirement: Client credentials token (LND-INT-001)

The system SHALL issue a bearer token to a registered channel client that presents its client id and secret with grant type `client_credentials`, either by HTTP Basic or in the form body. The token expires 15 minutes after issue. A wrong secret or an unknown client SHALL get 401 problem details. A missing or unsupported grant type SHALL get 400 problem details.

#### Scenario: Valid credentials return a token

- **GIVEN** a channel client is registered for this tenant
- **WHEN** the client requests a token with grant type `client_credentials` and its id and secret by HTTP Basic
- **THEN** the response is 200 with an access token, token type `Bearer`, `expires_in` 900 and `Cache-Control: no-store`

#### Scenario: Credentials in the form body are accepted

- **GIVEN** a channel client is registered for this tenant
- **WHEN** the client requests a token with grant type `client_credentials` and its id and secret in the form body
- **THEN** the response is 200 with an access token and token type `Bearer`

#### Scenario: Wrong secret is rejected

- **GIVEN** a channel client is registered for this tenant
- **WHEN** the client requests a token with its id and a wrong secret
- **THEN** the response is 401 problem details

#### Scenario: Unknown client is rejected

- **GIVEN** no channel client is registered with id `nobody`
- **WHEN** a client requests a token with id `nobody` and any secret
- **THEN** the response is 401 problem details

#### Scenario: Unsupported grant type is rejected

- **GIVEN** a channel client is registered for this tenant
- **WHEN** the client requests a token with its id and secret and grant type `password`
- **THEN** the response is 400 problem details

### Requirement: Channel client from the environment (LND-INT-001)

At startup the system SHALL register the channel client named by the environment (tenant, client id, secret) so that it can get tokens, replacing any earlier secret for that client id. With none of the three set, it SHALL register no client. With only some set, a secret shorter than 32 characters, a tenant that does not exist, or a client id that belongs to another tenant, the system SHALL fail to start, leaving the other tenant's client unchanged.

#### Scenario: Client from the environment can get a token

- **GIVEN** the environment names this tenant, client id `env-app` and a 32-character secret
- **WHEN** the system starts and the client requests a token with that id and secret
- **THEN** the response is 200 with an access token

#### Scenario: Old secret stops working after rotation

- **GIVEN** the system started with client id `env-app` and one secret, then restarted with a different secret
- **WHEN** the client requests a token with the old secret
- **THEN** the response is 401 problem details

#### Scenario: Partial channel client configuration stops startup

- **GIVEN** the environment sets the channel client id and secret but no tenant
- **WHEN** the system starts
- **THEN** startup fails

#### Scenario: Short channel client secret stops startup

- **GIVEN** the environment names this tenant, a client id and a 31-character secret
- **WHEN** the system starts
- **THEN** startup fails

#### Scenario: Channel client for an unknown tenant stops startup

- **GIVEN** the environment names a tenant that does not exist, a client id and a 32-character secret
- **WHEN** the system starts
- **THEN** startup fails

#### Scenario: Channel client of another tenant is not taken over

- **GIVEN** another tenant has a channel client `shared-app`, and the environment names this tenant, client id `shared-app` and a 32-character secret
- **WHEN** the system starts
- **THEN** startup fails, and the other tenant's client still belongs to that tenant and still gets a token with its own secret

### Requirement: Channel routes need a channel token (LND-NFR-009)

The system SHALL reject a request to a channel route with 401 problem details when it carries no bearer token, an unknown token or an expired token. A valid staff token on a channel route SHALL get 403 problem details.

#### Scenario: Missing token on a channel route is rejected

- **GIVEN** the default setup with no token
- **WHEN** a client calls a channel route without a token
- **THEN** the response is 401 problem details

#### Scenario: Expired channel token is rejected

- **GIVEN** a channel client got a token more than 15 minutes ago
- **WHEN** the client calls a channel route with that token
- **THEN** the response is 401 problem details

#### Scenario: Staff token on a channel route is refused

- **GIVEN** a staff user holding every staff role is signed in
- **WHEN** the client calls a channel route with the staff token and a customer reference
- **THEN** the response is 403 problem details

### Requirement: Staff routes refuse channel tokens (LND-NFR-009)

The system SHALL refuse a valid channel token on any staff route with 403 problem details, whatever roles the route allows.

#### Scenario: Channel token on a staff route is refused

- **GIVEN** a channel client of this tenant holds a valid token, and a staff route allows every staff role
- **WHEN** the client calls that staff route with the channel token
- **THEN** the response is 403 problem details

### Requirement: Customer reference on each channel request (LND-INT-001)

The system SHALL require every channel request to carry the borrower's customer reference (1 to 64 letters, digits, `-` or `_`). It SHALL give that reference to the route, and SHALL reject a missing or malformed reference with 400 problem details. The reference is trusted as sent by the authenticated client.

#### Scenario: Channel token reaches a channel route

- **GIVEN** a channel client of this tenant holds a valid token
- **WHEN** the client calls a channel route with that token and customer reference `CUST-0001`
- **THEN** the response is 200 and the route received customer reference `CUST-0001`

#### Scenario: Missing customer reference is rejected

- **GIVEN** a channel client of this tenant holds a valid token
- **WHEN** the client calls a channel route with that token and no customer reference
- **THEN** the response is 400 problem details

#### Scenario: Malformed customer reference is rejected

- **GIVEN** a channel client of this tenant holds a valid token
- **WHEN** the client calls a channel route with that token and customer reference `CUST 0001;`
- **THEN** the response is 400 problem details

### Requirement: Tenant comes from the channel client (LND-NFR-007)

The system SHALL scope every tenant-owned read and write on a channel route to the tenant of the client that holds the token.

#### Scenario: Another tenant's client sees none of this tenant's holidays

- **GIVEN** this tenant has a holiday on Monday 2026-03-09, and a client of another tenant whose 2026 holidays do not include that date holds a valid token
- **WHEN** the client calls a channel route that returns the business day 1 day after Friday 2026-03-06 for the caller's tenant
- **THEN** the response is 200 with date 2026-03-09
