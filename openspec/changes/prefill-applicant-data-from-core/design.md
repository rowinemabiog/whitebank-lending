# Design

## Context

Intake (#16) accepts applications from the channel apps, but it doesn't know whether the borrower is an existing bank customer. The core client (#5) only quotes. `LND-INT-002` needs a core customer lookup, a channel endpoint the apps call to pre-fill their form, and a durable link from the application to its core customer, recording which fields came from core.

## Goals / Non-Goals

**Goals:** `getCustomer(cif)` on the core client and simulator; `GET /v1/customers/{cif}/prefill`; an optional `cif` on submission that stores the core link and each field's source.

**Non-Goals:** reusing KYC records beyond status, writing back to core, the core link in `ApplicationSubmitted`, sandbox and live core, staff-assisted pre-fill.

## Decisions

### Core client

`core-banking.ts` adds:

```ts
export type KycStatus = 'verified' | 'expired' | 'none';
export interface DepositAccount { accountRef: string; type: 'savings' | 'current' }
export interface CoreCustomer {
  providerMode: ProviderMode;
  cif: string;
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  kycStatus: KycStatus;
  depositAccounts: DepositAccount[];
}
abstract getCustomer(cif: string): Promise<CoreCustomer | null>; // null = unknown CIF
```

Why `null` rather than an exception: intake maps "unknown" to 404 on the prefill route and to 422 on submission, so a domain-neutral `null` is simpler than catching an exception. A core outage raises the existing `CoreUnavailable` (503).

### Simulated core

- **The CIF is the persona key.** The bureau, KYC and other simulators already key on it, so one persona behaves the same everywhere.
- **The `core` block is plain data**, not a `Behaviour<R>`. `Persona` gains `core?: { fullName; birthDate; kycStatus; depositAccounts }`.
  - `SimulatedCoreBanking.getCustomer` throws `CoreUnavailable` for `SYN-OUTAGE`. This mirrors the reserved `SIM-OUTAGE` product, so core has one outage error.
  - It returns `PERSONAS[cif]?.core` with `providerMode: 'simulated'` and the `cif`, or `null` when the persona has no `core` block.
- **Data:** `SYN-F1-PRIME` gets `Synthetic Prime Borrower`, `1988-04-12`, `verified`, and accounts `SYN-ACCT-F1-0001` (savings) and `SYN-ACCT-F1-0002` (current). All of it is synthetic (PRD 9.5).

### Prefill route

- **Where:** `CustomersController` in `apps/api/src/intake/customers.controller.ts`, at `@Channel() @Controller('customers')`, route `GET :cif/prefill`.
- **CIF validation:** the path param is validated by a `CifParams` DTO with `@Matches(/^[A-Za-z0-9_-]{1,64}$/)` through the global `ValidationPipe`, so a malformed CIF gets 400. The regex is the same as the customer-reference one, duplicated rather than exported from platform: one line isn't worth widening platform's surface.
- **Response:** `CustomerPrefillDto` with `providerMode`, `cif`, `fullName`, `birthDate`, `kycStatus` and `depositAccounts[]` (`accountRef`, `type`).
- **Errors:** `null` from core → `NotFoundException('Customer not found')`.

### Submission with a CIF

- **Body:** `SubmitApplicationDto` gains an optional `cif` (`@IsOptional() @Matches(CIF)`), so a malformed one gets 400.
- **Service:** `SubmitApplicationInput` gains `cif?: string`.
- **Order in `IntakeService.submit`:** run the existing consent and product checks first. Then, when `cif` is set, call `core.getCustomer(cif)` before the transaction.
  - `null` → 422 `cif ${cif} is not a known core customer`.
  - `CoreUnavailable` propagates as 503.
  - Nothing is stored either way.
- **Fields taken from core:** computed against core's data, in this fixed order, as names from the API body:
  - `fullName` when it equals core's (exact, after the DTO's trim);
  - `birthDate` when it equals core's;
  - `disbursementAccountRef` when it is one of core's `accountRef`s.
- **Stored:** `coreCustomerId = cif`, `coreKycStatus = customer.kycStatus`, `coreProviderMode = customer.providerMode` and `fieldsFromCore` go into the same insert. The provider mode is stored so a simulated or sandbox KYC status is never read back as if live (LND-IH-008).

### Table change

`applications` gains:

| Column               | Type                           | Constraint                                                                                                                |
| -------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `core_customer_id`   | `text NULL`                    |                                                                                                                           |
| `core_kyc_status`    | `text NULL`                    | `CHK_applications_core_kyc_status`: `core_kyc_status IN ('verified','expired','none')`                                    |
| `core_provider_mode` | `text NULL`                    | `CHK_applications_core_provider_mode`: `core_provider_mode IN ('simulated','sandbox','live')`                             |
| `fields_from_core`   | `text[] NOT NULL DEFAULT '{}'` | `CHK_applications_fields_from_core`: `fields_from_core <@ ARRAY['fullName','birthDate','disbursementAccountRef']::text[]` |

`CHK_applications_core_link`: `(core_customer_id IS NULL) = (core_kyc_status IS NULL) AND (core_customer_id IS NULL) = (core_provider_mode IS NULL) AND (core_customer_id IS NOT NULL OR fields_from_core = '{}')`.

One generated migration, `LinkApplicationsToCore`. Existing rows get null, null, null and `{}`, which is exactly a new-to-bank application.

### Read-back

`ApplicantViewDto` adds `coreCustomerId: string | null`, `coreKycStatus: KycStatus | null`, `coreProviderMode: ProviderMode | null` and `fieldsFromCore: ('fullName' | 'birthDate' | 'disbursementAccountRef')[]`. `ApplicationRecord` carries the same four fields. The submit and read responses share `toDto`, so both show them.

### Module wiring

`IntakeModule` imports `IntegrationHubModule`. Intake imports `CoreBankingClient` and the `KycStatus`, `CoreCustomer` and `ProviderMode` types from `integration-hub/index.ts` only (ADR-0001 R2).

### Decisions from the grill

- **CIF = persona key in simulation.** Why: one synthetic identity across every simulator.
- **Only `SYN-F1-PRIME` has core data; `SYN-OUTAGE` fails; every other key is unknown.** Why: F1 is the only flow that needs it; add personas when a flow does.
- **Prefill response: `providerMode`, `cif`, `fullName`, `birthDate`, `kycStatus`, `depositAccounts[{accountRef, type}]`, with no balances.** Why: that's what the form needs. Balances are core's system of record (ADR-0003 R1).
- **Errors: unknown → 404, malformed → 400, outage → 503.** Why: these match the existing problem-details conventions (ADR-0004).
- **The path CIF need not equal `X-Customer-Ref`.** Why: the channel spec already trusts the reference as sent by the authenticated client, so matching them adds no security, and a customer ref need not be a CIF.
- **An optional top-level `cif` on submission. The server looks up core and decides which fields came from core by comparison, and stores the KYC status at submission.** Why: provenance isn't taken on the client's word, and an edited pre-filled field is correctly marked as the borrower's.
- **Unknown CIF on submission → 422; outage → 503; nothing stored.** Why: an unverified core link must never be stored.
- **Read-back shows `coreCustomerId`, `coreKycStatus` and `fieldsFromCore`; `ApplicationSubmitted` is unchanged.** Why: no consumer needs it yet.
- **The core link also stores and shows `coreProviderMode`** (added after proposal verification). Why: stored provider output must stay labelled (LND-IH-008, AGENTS.md non-negotiable), and production may run core in simulated mode.
- **All requirements go in the new `intake-customer-prefill` capability.** Why: the issue names it, and it leaves `integration-hub-core-banking` and `intake-application-submission` free for parallel issues.

## Rejected

- **Requiring the path CIF to equal `X-Customer-Ref`:** no real security gain, because the reference is trusted as sent, and it breaks when customer refs aren't CIFs.
- **The client declares which fields it pre-filled:** provenance would rest on the client's word, and the server can check it cheaply.
- **The server overrides the applicant fields with core's values when a CIF is given:** the borrower could not correct stale core data, and the body shape would change.
- **Accepting a CIF submission during a core outage without a link:** that silently loses `LND-INT-002` for the application. 503 lets the app retry.
- **The `core` persona block as a `Behaviour<R>` through `simulate()`:** `simulate()` throws `ProviderUnavailable`, which would give core a second outage error next to `CoreUnavailable`.
- **Exporting `CUSTOMER_REF` from platform:** it would widen platform's public surface for one regex.
- **A delta on `integration-hub-core-banking` for `getCustomer`:** the lookup is tested end to end through the prefill route, and a separate delta would block parallel changes to that capability.

## Risks / Trade-offs

- Exact name matching marks a case or whitespace variant as borrower-entered. That is acceptable: it only under-claims core provenance, never over-claims it.
- `core_kyc_status` is a snapshot at submission. Later KYC changes in core don't update it, and that's intended for an audit trail.

## Migration Plan

One additive migration with defaults, so no backfill is needed. Rollback with `migration:revert`.
