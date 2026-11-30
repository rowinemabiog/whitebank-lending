# platform-staff-shell Specification

## Purpose

The staff app's sign-in, shell and navigation: how bank staff sign in, which landing page and navigation groups each role gets, and what the shell shows around every screen.

## Requirements

### Requirement: Sign-in with a simulated persona (LND-PLT-001)

While simulated identity is enabled (ADR-0006), the staff app SHALL offer a sign-in page that lists every user the API accepts for simulated sign-in, by display name and title. Choosing a user SHALL sign them in and open their landing page.

#### Scenario: Sign-in page lists the simulated personas

- **GIVEN** simulated identity is enabled and the nine prototype personas are seeded
- **WHEN** a visitor opens the sign-in page
- **THEN** the page lists Grace Lim, Paolo Tan, Rina Aquino, Marco Bautista, Ella Reyes, Jun Ramos, Celia Ortiz, Diane Yu and Leo Santiago, each with their title

### Requirement: Sign-in is required (LND-PLT-001)

Every staff app page except sign-in SHALL require a signed-in session. A visitor with no session, or whose session the API no longer accepts, SHALL be sent to the sign-in page.

#### Scenario: Unauthenticated visitor is sent to sign-in

- **GIVEN** a visitor who has not signed in
- **WHEN** they open the Work queues page
- **THEN** they are on the sign-in page

#### Scenario: Visitor with a revoked session is sent to sign-in

- **GIVEN** a staff user signed in to the staff app whose session token has since been revoked at the API
- **WHEN** they open the Work queues page
- **THEN** they are on the sign-in page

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

### Requirement: Navigation filtered by role (LND-PLT-001)

The navigation SHALL show only the groups and items whose role list includes one of the signed-in user's roles, following the prototype navigation. It SHALL NOT show Phase 2 items.

#### Scenario: Branch officer sees only My work and Applications

- **GIVEN** the seeded user `branch` is signed in
- **WHEN** they look at the navigation
- **THEN** it shows exactly the groups My work and Applications, with Work queues, SLA watch, All applications, New assisted application and Email and file intake

#### Scenario: Compliance sees every group

- **GIVEN** the seeded user `compliance` is signed in
- **WHEN** they look at the navigation
- **THEN** it shows the groups My work, Applications, Closing and booking, Collateral, Collections, Reports, Compliance and Configuration, and no Agency assignment item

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

### Requirement: Unbuilt screens say they are not in this release (LND-PLT-001)

A navigation route the user may open but whose screen is not built yet SHALL show its navigation group and label, and say it is not in this release.

#### Scenario: An unbuilt screen says it is not in this release

- **GIVEN** the seeded user `branch` is signed in
- **WHEN** they open SLA watch
- **THEN** the page shows the title SLA watch under My work and says "Not in this release"

### Requirement: Shell shows the tenant and the signed-in user (LND-PLT-003)

Every signed-in page SHALL show the signed-in user's tenant name and the user's name and title.

#### Scenario: Header shows the tenant name and signed-in user

- **GIVEN** the seeded user `approver` of the Phase 1 tenant Kalinaw Bank is signed in
- **WHEN** they open any page
- **THEN** the page shows Kalinaw Bank, Rina Aquino and Approver

### Requirement: Compliance read-only notice (LND-CMP-011)

For users with the compliance role, every signed-in page SHALL show a notice that their access is read-only.

#### Scenario: Compliance sees the read-only notice

- **GIVEN** the seeded user `compliance` is signed in
- **WHEN** they open any page
- **THEN** the page shows "Read-only access", and the same page opened by `risk` does not

### Requirement: Sign out (LND-PLT-001)

Signing out SHALL end the session at the API, so its token no longer works, and SHALL return the user to the sign-in page.

#### Scenario: Sign out clears the session and returns to sign-in

- **GIVEN** the seeded user `ops` is signed in
- **WHEN** they sign out
- **THEN** they are on the sign-in page, opening Booking sends them back to sign-in, and the API rejects their former token with 401
