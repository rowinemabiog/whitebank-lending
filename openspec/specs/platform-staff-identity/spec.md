# platform-staff-identity Specification

## Purpose

Who is calling each staff route, which roles they hold and which tenant they act for, so that access follows the bank's role templates, compliance stays read-only outside its own section, and tenant data is scoped to the signed-in user. Sign-in is simulated until the WhiteBank backoffice identity module is integrated.

## Requirements

### Requirement: Simulated sign-in (LND-PLT-001)

Until the WhiteBank backoffice identity module is integrated, the system SHALL let a staff user sign in by username alone when the identity mode is simulated and the deployment is not production. A successful sign-in returns an opaque bearer token, the time it expires (8 hours after sign-in) and the user's roles. In any other identity mode, or in production, the system SHALL refuse sign-in with a 403 problem details response. An unknown username SHALL get a 401 problem details response.

#### Scenario: Simulated sign-in returns a token and roles

- **GIVEN** the identity mode is simulated, the deployment is not production, and the seeded user `opssup` exists
- **WHEN** a client signs in as `opssup`
- **THEN** the response is 201 with a token, an expiry 8 hours from now, and roles `ops` and `opssup`

#### Scenario: Sign-in is refused when the identity mode is not simulated

- **GIVEN** the identity mode is not set, and the seeded user `ops` exists
- **WHEN** a client signs in as `ops`
- **THEN** the response is 403 problem details

#### Scenario: Sign-in is refused in production

- **GIVEN** the identity mode is simulated, the deployment is production, and the seeded user `ops` exists
- **WHEN** a client signs in as `ops`
- **THEN** the response is 403 problem details

#### Scenario: Unknown user is rejected

- **GIVEN** the identity mode is simulated, the deployment is not production, and no user `nobody` exists
- **WHEN** a client signs in as `nobody`
- **THEN** the response is 401 problem details

### Requirement: Simulated user list (LND-PLT-001)

The system SHALL list, without sign-in, the users that simulated sign-in accepts, each with username, display name and title, under the same identity-mode and production conditions as simulated sign-in, and SHALL refuse the list with 403 problem details otherwise. The nine prototype personas SHALL be created for the Phase 1 tenant by the demo seed (see "Demo personas come from the demo seed only").

#### Scenario: Seeded personas are listed

- **GIVEN** the demo seed has run, the identity mode is simulated and the deployment is not production
- **WHEN** a client lists the simulated users
- **THEN** the response is 200 and includes `branch`, `officer`, `approver`, `ops`, `opssup`, `collections`, `risk`, `compliance` and `admin`, each with a display name and title

#### Scenario: Simulated user list is refused when the identity mode is not simulated

- **GIVEN** the identity mode is not set
- **WHEN** a client lists the simulated users
- **THEN** the response is 403 problem details

### Requirement: Sign-in is required (LND-NFR-009)

The system SHALL reject every request to a staff route that carries no bearer token, an unknown token, an expired token or a signed-out token with a 401 problem details response. The health check and the two simulated sign-in routes SHALL stay open without a token.

#### Scenario: Missing token is rejected

- **GIVEN** the default setup with no signed-in user
- **WHEN** a client requests the current staff profile without a token
- **THEN** the response is 401 problem details

#### Scenario: Expired token is rejected

- **GIVEN** a user signed in more than 8 hours ago
- **WHEN** the client requests the current staff profile with that token
- **THEN** the response is 401 problem details

#### Scenario: Health check needs no token

- **GIVEN** the default setup with no signed-in user
- **WHEN** a client requests the health check without a token
- **THEN** the response is 200

### Requirement: Sign out (LND-PLT-001)

The system SHALL let a signed-in user end their session, after which the token SHALL be rejected like an unknown token.

#### Scenario: Signed-out token is rejected

- **GIVEN** a user is signed in
- **WHEN** the client signs out and then requests the current staff profile with the same token
- **THEN** the sign-out response is 204 and the profile response is 401 problem details

### Requirement: Current staff profile (LND-PLT-001)

The system SHALL return to any signed-in staff user their own username, display name, title, unit and roles, and the name of their own tenant.

#### Scenario: Profile is returned

- **GIVEN** the seeded user `approver` is signed in
- **WHEN** the client requests the current staff profile
- **THEN** the response is 200 with username `approver`, display name `Rina Aquino`, title `Approver`, its unit, roles `approver` and tenant name `Kalinaw Bank`

#### Scenario: Another tenant's user gets their own tenant name

- **GIVEN** another tenant named `Second Test Bank` has a signed-in user
- **WHEN** that user requests the current staff profile
- **THEN** the response is 200 with tenant name `Second Test Bank`, not `Kalinaw Bank`

### Requirement: Route access follows roles (LND-NFR-009)

The system SHALL allow a signed-in user to call a staff route only when the user holds one of the roles the route allows, and SHALL refuse with 403 problem details otherwise. A staff route that names no allowed roles SHALL be refused to every user. The compliance role has the further read access set out in "Compliance is read-only".

#### Scenario: Role outside the route's list is refused

- **GIVEN** a staff route allows only the `ops` role, and a user with only the `branch` role is signed in
- **WHEN** the client calls that route
- **THEN** the response is 403 problem details

#### Scenario: Role in the route's list is allowed

- **GIVEN** a staff route allows only the `ops` role, and a user with roles `ops` and `opssup` is signed in
- **WHEN** the client calls that route
- **THEN** the response is 200

#### Scenario: Route without roles is refused

- **GIVEN** a staff route names no allowed roles, and a user holding every staff role is signed in
- **WHEN** the client calls that route
- **THEN** the response is 403 problem details

### Requirement: Compliance is read-only (LND-CMP-011)

The system SHALL let a user with the `compliance` role read (GET) any staff route that names allowed roles, and SHALL refuse any other method with 403 problem details unless the route names `compliance` among its allowed roles.

#### Scenario: Compliance can read any staff route

- **GIVEN** a staff GET route allows only the `ops` role, and a user with only the `compliance` role is signed in
- **WHEN** the client calls that route
- **THEN** the response is 200

#### Scenario: Compliance cannot change data outside its routes

- **GIVEN** a staff POST route allows only the `ops` role, and a user with only the `compliance` role is signed in
- **WHEN** the client calls that route
- **THEN** the response is 403 problem details

#### Scenario: Compliance can act on routes that name it

- **GIVEN** a staff POST route allows the `compliance` role, and a user with only the `compliance` role is signed in
- **WHEN** the client calls that route
- **THEN** the response is 201

### Requirement: Tenant comes from the signed-in user (LND-NFR-007)

The system SHALL scope every tenant-owned read and write on a staff route to the tenant of the signed-in user. Channel routes take the tenant from the channel client instead (`platform-channel-access`).

#### Scenario: Another tenant's user sees none of this tenant's holidays

- **GIVEN** this tenant has a holiday on Monday 2026-03-09, and a user of another tenant whose 2026 holidays do not include that date is signed in
- **WHEN** the client asks for the business day 1 day after Friday 2026-03-06
- **THEN** the response is 200 with date 2026-03-09

### Requirement: Demo personas come from the demo seed only (LND-PLT-001)

Database migrations SHALL create no staff users and no tenants. On a database that already holds them, migrations SHALL remove the nine prototype personas and the Phase 1 tenant, and SHALL leave every other tenant and staff user unchanged. The demo seed SHALL create the Phase 1 tenant (`Kalinaw Bank`) and the nine prototype personas, SHALL be safe to run again, and SHALL refuse to run in production without writing anything.

#### Scenario: Migrations alone create no personas or tenant

- **GIVEN** an empty database
- **WHEN** every migration runs and the demo seed does not
- **THEN** the database holds no staff users and no tenants

#### Scenario: Removing demo personas leaves other tenants unchanged

- **GIVEN** a database holding the nine prototype personas, the Phase 1 tenant, and another tenant with one staff user
- **WHEN** the migration that removes demo data runs
- **THEN** the nine personas and the Phase 1 tenant are gone, and the other tenant and its staff user remain

#### Scenario: Demo seed in production writes no personas or tenant

- **GIVEN** the deployment is production
- **WHEN** the demo seed runs
- **THEN** it fails, and the number of staff users and tenants is unchanged
