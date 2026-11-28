## MODIFIED Requirements

### Requirement: Income results are labelled with their provider mode (LND-IH-008)

The system SHALL label every income verification result, verified or unverified, with the provider mode that produced it (`simulated`, `sandbox` or `live`).

#### Scenario: Prime persona returns verified income equal to declared, labelled simulated

- **GIVEN** no income verification provider mode is configured, outside production
- **WHEN** a module asks to verify income for `SYN-F1-PRIME` with declared monthly income 78000.00
- **THEN** the result is verified, labelled `simulated`, with verified monthly income 78000.00 from `payroll`, employer `Lumen Health Systems` and 72 months of history
