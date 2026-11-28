# Spec Delta

## MODIFIED Requirements

### Requirement: Tenant comes from the signed-in user (LND-NFR-007)

The system SHALL scope every tenant-owned read and write on a staff route to the tenant of the signed-in user. Channel routes take the tenant from the channel client instead (`platform-channel-access`).

#### Scenario: Another tenant's user sees none of this tenant's holidays

- **GIVEN** this tenant has a holiday on Monday 2026-03-09, and a user of another tenant whose 2026 holidays do not include that date is signed in
- **WHEN** the client asks for the business day 1 day after Friday 2026-03-06
- **THEN** the response is 200 with date 2026-03-09
