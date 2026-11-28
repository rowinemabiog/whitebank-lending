# Spec Delta

## MODIFIED Requirements

### Requirement: Current staff profile (LND-PLT-001)

The system SHALL return to any signed-in staff user their own username, display name, title, unit and roles, and the name of their own tenant.

#### Scenario: Profile is returned

- **GIVEN** the seeded user `approver` is signed in
- **WHEN** the client requests the current staff profile
- **THEN** the response is 200 with username `approver`, display name `Rina Aquino`, title `Approver`, its unit, roles `approver` and tenant name `Kalinaw Bank`

#### Scenario: Another tenant's user gets their own tenant name

- **GIVEN** another tenant named `Tala Savings Bank` has a signed-in user
- **WHEN** that user requests the current staff profile
- **THEN** the response is 200 with tenant name `Tala Savings Bank`, not `Kalinaw Bank`
