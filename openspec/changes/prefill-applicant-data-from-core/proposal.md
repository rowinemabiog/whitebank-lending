# Proposal

## Why

F1 step 02 says WhiteBank Lending pre-fills an existing customer's data from core. Today the mobile and web apps must ask the borrower for everything, and an application has no link to the core customer it belongs to. This change, issue #17, delivers `LND-INT-002`: a channel endpoint returns what core knows about a customer, and a submission that names a CIF stores the core link and records which fields came from core.

## What Changes

- **Core client:** `CoreBankingClient.getCustomer(cif)` returns the customer's full name, birth date, KYC status (`verified`, `expired` or `none`) and deposit accounts (account ref and type `savings` or `current`), labelled with the provider mode. An unknown CIF returns `null`. A core outage raises `CoreUnavailable`.
- **Simulated core:** the CIF is the persona key. `SYN-F1-PRIME` gets a `core` block: `Synthetic Prime Borrower`, born `1988-04-12`, KYC `verified`, accounts `SYN-ACCT-F1-0001` (savings) and `SYN-ACCT-F1-0002` (current). `SYN-OUTAGE` raises `CoreUnavailable`. Every other key is unknown.
- **`GET /v1/customers/{cif}/prefill`** (channel route): 200 with `providerMode`, `cif`, `fullName`, `birthDate`, `kycStatus` and `depositAccounts`. Unknown CIF → 404, malformed CIF → 400, core outage → 503, all as problem details. No balances.
- **Submission with a CIF:** `POST /v1/applications` accepts an optional `cif`. The server looks it up in core and stores the core customer id, the KYC status at submission, the core provider mode that answered (so a simulated status stays labelled, `LND-IH-008`), and which of `fullName`, `birthDate` and `disbursementAccountRef` match core (the fields taken from core). Unknown CIF → 422 naming `cif`, core outage → 503; both store nothing and publish nothing. Without `cif`, nothing changes.
- **Read-back:** the application's `applicant` adds `coreCustomerId`, `coreKycStatus`, `coreProviderMode` and `fieldsFromCore` (null, null, null and `[]` for a new-to-bank application).

## Capabilities

### New Capabilities

- `intake-customer-prefill`: the prefill endpoint, core lookup labelled with its provider mode, and linking a submission to its core customer with the source of each pre-filled field.

### Modified Capabilities

None. `intake-application-submission` stays as it is: a submission without a CIF behaves exactly as before, and the CIF behaviour lives in the new capability.

## Impact

- **Nest modules:**
  - `integration-hub`: `getCustomer` on the core client and the simulator, and the `core` persona block. Its `index.ts` exports the new types.
  - `intake`: new `CustomersController`. `IntakeService.submit` takes an optional CIF. `IntakeModule` imports `IntegrationHubModule`.
- **Database:** one generated migration adds nullable `core_customer_id`, `core_kyc_status` and `core_provider_mode`, and `fields_from_core text[] NOT NULL DEFAULT '{}'`, to `applications`, with CHECK constraints.
- **API contract:** one new route, and new optional or added fields on the application endpoints, in `openapi.json`.
- **Docs:** `docs/integration-hub.md` notes the core `getCustomer` persona block.
- **Dependencies:** none.

## Out of scope

- Reusing KYC records beyond their status (for example, skipping eKYC for a verified customer).
- Writing back to core.
- Adding the core link to the `ApplicationSubmitted` payload; added when a consumer needs it.
- Sandbox and live core providers, and a core conformance suite.
- Staff-assisted pre-fill (`LND-INT-005`).
