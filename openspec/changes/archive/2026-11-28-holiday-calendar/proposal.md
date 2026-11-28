# Proposal

## Why

SLAs and due dates across lending are counted in business days. One example is the staff prototype's "Report due: in 5 business days" for appraisals. Today the API has no notion of a holiday, so every module that needs a deadline would invent its own. Issue #1 delivers the read side of `LND-PLT-005` (holiday calendars and business-day rules per tenant). It is also the dry run of the spec-driven workflow.

## What Changes

- New `holidays` table, one row per tenant per holiday date (`tenant_id NOT NULL`, ADR-0002 R1). A migration seeds it with the Philippine public holidays (regular holidays and special non-working days) from the official presidential proclamations for 2026 and 2027. The 2027 Eid holidays aren't proclaimed yet; a follow-up migration adds them. The rows go under a fixed, synthetic Phase 1 tenant id.
- New endpoint `GET /v1/calendar/business-day?from=YYYY-MM-DD&days=N` returning `{ "date": "YYYY-MM-DD" }`:
  - `days` is a required integer from 0 to 365. When `days` is 1 or more, the endpoint returns the Nth business day strictly after `from`. When `days` is 0, it returns `from` if that is a business day, otherwise the next business day.
  - A business day is Monday to Friday and not a holiday of the requesting tenant.
  - If the tenant has no holidays in a calendar year the calculation passes through, the endpoint returns a 422 problem+json instead of a date that might fall on an unknown holiday.
  - Invalid input (missing parameters, a `from` that is not a valid calendar date, `days` that is not an integer from 0 to 365) returns a 400 problem+json.
- **Tenant context:** the requesting tenant is the deployment's tenant, read from the new `TENANT_ID` environment variable (Phase 1 is one bank per deployment). It moves to the signed-in identity when `LND-PLT-001` (staff auth via backoffice identity) lands. `TENANT_ID` is added to `apps/api/.env.example` with the same synthetic id the seed uses.
- `apps/api/openapi.json` gains the new route.

## Capabilities

### New Capabilities

- `platform-business-days`: business-day arithmetic over each tenant's holiday calendar, used for SLAs and due dates.

### Modified Capabilities

None.

## Impact

- **Nest modules:** a new `platform` module (`apps/api/src/platform/`, PRD 6.11 per the AGENTS.md module table) owns the `holidays` entity, the service and the controller. It is the first module in the API; later `LND-PLT-*` work (feature flags, audit log, tenant settings) joins it. `app.module.ts` imports it.
- **Database:** one new migration creates and seeds `holidays`.
- **API contract:** one new `GET` route, tag `calendar`, so `openapi.json` gains an entry. No existing route changes.
- **Config:** a new required env var `TENANT_ID` (UUID). The API refuses to start without it, as it already does without `DATABASE_URL`.
- **Dependencies:** none added. Date arithmetic uses the standard library on `YYYY-MM-DD` strings. Validation uses class-validator, which is already installed.

## ADR deviations

- **ADR-0002 R2 (calendars live in tenant configuration, versioned per P1):** this change departs from it on purpose, for two things:
  - Holidays live in a plain `holidays` table that migrations load. It has no versions, no draft or publish states and no maker-checker.
  - The Saturday and Sunday weekend is fixed in code for every tenant.

  **Why:** the config-versioning and maker-checker ADR doesn't exist yet (deferred in `docs/setup-decisions.md`), so there is no versioned config to put the calendar in. Phase 1 has one bank, and its calendar changes only through reviewed migrations.

  **Remedy:** when that ADR lands, holidays and per-tenant weekend rules move into versioned tenant config, together with the editing UI. The PR repeats this under "ADR violations".

## Out of scope

- Editing holidays from the staff app (Configuration → Tenant settings). It waits for the config-versioning and maker-checker ADR. Until then, each new year's holidays arrive in a new migration.
- Per-tenant weekend rules. Saturday and Sunday are non-business days for every tenant, the same for every bank, so this is not bank-specific code under ADR-0002 R2. Per-tenant rules come with the config-versioning ADR.
- Tenant resolution from auth (`LND-PLT-001`) and multi-tenant isolation hardening (`LND-PLT-002`, Phase 2).
- Times of day and timezones. The API works on calendar dates only, and the caller supplies the date in the tenant's own timezone.
- Business-day arithmetic backwards (`days < 0`) and counting business days between two dates. No consumer needs them yet.
