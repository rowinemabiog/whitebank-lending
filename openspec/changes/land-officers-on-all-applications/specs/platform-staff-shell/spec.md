## MODIFIED Requirements

### Requirement: Landing page per role (LND-PLT-001)

After sign-in, and when opening the staff app's root, a staff user SHALL land on their role's landing page:

- branch officer and loan officer: All applications;
- approver: Approvals;
- loan operations and its supervisor: Booking;
- collections: Collector queue;
- credit risk manager: Decisioning dashboard;
- compliance: Audit log;
- tenant administrator: Products.

#### Scenario: Each role lands on its landing page

- **GIVEN** the nine seeded personas
- **WHEN** each signs in
- **THEN** `branch` and `officer` land on All applications, `approver` on Approvals, `ops` and `opssup` on Booking, `collections` on Collector queue, `risk` on Decisioning dashboard, `compliance` on Audit log and `admin` on Products

#### Scenario: Opening the root goes to the landing page

- **GIVEN** the seeded user `approver` is signed in
- **WHEN** they open the staff app's root address
- **THEN** they are on Approvals

### Requirement: Routes outside the role's navigation (LND-PLT-001)

Opening a navigation route that the signed-in user's roles do not include SHALL take them to their landing page. Opening an address that is no staff app route SHALL show a "Not found" page with a way back to the landing page.

#### Scenario: A route outside the role's navigation goes to the landing page

- **GIVEN** the seeded user `branch` is signed in
- **WHEN** they open the Audit log page
- **THEN** they are on All applications

#### Scenario: An unknown route shows not found

- **GIVEN** the seeded user `branch` is signed in
- **WHEN** they open an address that is no staff app route
- **THEN** the page says "Not found" and offers a link to All applications
