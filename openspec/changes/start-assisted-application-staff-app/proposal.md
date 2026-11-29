# Proposal

## Why

Issue #66: the challenge tester must run F1, F2 and the bureau-outage failure case in the staff app only, with no curl or Swagger. Today the `new-app` route says "Not in this release", and applications come only from the seed or the channel API. This change lets a loan officer start a staff-assisted application (`LND-INT-005`) for a synthetic core customer, with the form pre-filled from core (`LND-INT-002`), explicit consent captured on the customer's behalf (`LND-INT-006`), and simulated data labelled as such (`LND-IH-008`).

## What Changes

- **`GET /v1/synthetic-customers`** (`@Roles('branch', 'officer')`): the customers the simulated core knows, each with its CIF, full name and scenario label: "Prime borrower: auto-approve" (`SYN-F1-PRIME`), "Thin file: referred" (`SYN-F2-THIN`), "Bureau outage: manual review" (`SYN-BUREAU-OUTAGE`). The route answers 404 unless core banking runs in simulated mode and `NODE_ENV` is not `production`.
- **`POST /v1/assisted-applications`** (`@Roles('branch', 'officer')`): the channel submission body without `channel`, with `cif` required. It runs through the same intake rules, consent checks, core lookup, `ApplicationSubmitted` event and decision pipeline as the channel route. It is stored with channel `branch`, applicant reference = the CIF, consents on channel `branch`, and the submitting staff user. It answers 201 with the application.
- **Pre-fill for staff**: `GET /v1/customers/{cif}/prefill` also accepts staff with `branch` or `officer`.
- **Loan purpose**: both submission routes accept an optional free-text `purpose` (1–200 characters). It is stored, returned on the application, and shown in case detail and on the case screen.
- **Case history**: the creation entry of a staff-assisted case has the staff user as actor (`Application submitted from branch`).
- **Simulated personas**: `SYN-F2-THIN` gains a core profile. A new persona, `SYN-BUREAU-OUTAGE`, has a core profile and a credit bureau that always fails as an outage. Its other checks answer as for an unknown reference.
- **Staff `new-app` screen**: the prototype's "New assisted application" layout. Cards: 1 · Customer (pick a synthetic customer, pre-filled read-only from core with a "Simulated" badge), 2 · Loan request (product, purpose, amount, tenor, declared income), Consent (three checkboxes), and Submit. On success it opens the new case. A "New assisted application" button is added on All applications for `branch` and `officer`.

## Capabilities

### New Capabilities

- `intake-assisted-application`: the synthetic-customer list and its gate, the assisted submission route (rules, roles, tenant, staff user), the three demo outcomes through the decision pipeline, resubmission, and the `new-app` screen.

### Modified Capabilities

- `intake-application-submission`: adds the optional loan purpose.
- `intake-customer-prefill`: branch and officer staff may read a pre-fill.
- `integration-hub-credit-bureau`: `SYN-BUREAU-OUTAGE` joins the personas that fail as an outage.
- `workflow-case-tracking`: the creation entry of a staff-assisted case names the staff user as actor.
- `workflow-case-view`: case detail and the case screen show the loan purpose.

## Impact

- **Nest modules:**
  - `intake`: a new `AssistedIntakeController`, `IntakeService.submit` accepting channel `branch` with the assisting staff user and a purpose, and pre-fill opened to staff.
  - `integration-hub`: personas only (`simulated/personas.ts`).
  - `workflow`: the creation activity's actor, and `purpose` on case detail.
  - `common`: `ApplicationSubmitted` gains an optional `assistedByName` (staff display name).
- **Database:** one migration adding `purpose`, `assisted_by_user_id` and `assisted_by_name` to `applications`.
- **API contract:** two new routes, `purpose` on the submission and application DTOs and on case detail, and pre-fill opened to staff.
- **Staff app:** a new `app/(shell)/new-app` page with a server action, a button on All applications, and a Purpose row on the case screen.
- **Dependencies:** none.

## Out of scope

- Save and resume (`LND-INT-003`), walk-in customers with no CIF, document upload or OCR at intake, email or file intake.
- The prototype's Employer, Monthly obligations and indicative repayment fields, the Documents card, and Save draft.
- A `branch` persona in the seed; the demo uses the officer.
- Duplicate-application detection: the same customer can be submitted again.
