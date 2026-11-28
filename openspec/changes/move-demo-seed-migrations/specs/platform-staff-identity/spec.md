## MODIFIED Requirements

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

## ADDED Requirements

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
