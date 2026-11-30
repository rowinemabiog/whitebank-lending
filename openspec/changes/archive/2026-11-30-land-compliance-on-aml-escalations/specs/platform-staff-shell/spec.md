## MODIFIED Requirements

### Requirement: Landing page per role (LND-PLT-001)

After sign-in, and when opening the staff app's root, a staff user SHALL land on their role's landing page:

- branch officer and loan officer: All applications;
- approver: Approvals;
- loan operations and its supervisor: Booking;
- collections: Collector queue;
- credit risk manager: Decisioning dashboard;
- compliance: AML escalations;
- tenant administrator: Products.

#### Scenario: Each role lands on its landing page

- **GIVEN** the nine seeded personas
- **WHEN** each signs in
- **THEN** `branch` and `officer` land on All applications, `approver` on Approvals, `ops` and `opssup` on Booking, `collections` on Collector queue, `risk` on Decisioning dashboard, `compliance` on AML escalations and `admin` on Products

#### Scenario: Opening the root goes to the landing page

- **GIVEN** the seeded user `approver` is signed in
- **WHEN** they open the staff app's root address
- **THEN** they are on Approvals
