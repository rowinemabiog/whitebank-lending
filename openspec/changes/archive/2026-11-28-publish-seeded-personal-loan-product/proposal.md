# Proposal

## Why

Intake (#16), decisioning (#18) and offers (#20) each need the product being applied for: its core product, amount and tenor ranges, the rate for a risk grade, the fee, and the version an application is pinned to. No `products` module exists yet. This change, issue #11, creates it with one seeded synthetic personal loan product (`PL` v1) that F1 steps 01 and 04 read from. It delivers the parts of `LND-PC-001`, `LND-PC-002` and `LND-PC-006` that a single seeded, published product needs.

## What Changes

- **New `products` module** with versioned, published loan products. Each version references a core product code and carries:
  - name;
  - amount range (min, max) and tenor range in months (min, max);
  - one nominal annual rate per risk grade A–E;
  - one fixed fee;
  - an auto-approval limit;
  - an automation setting (`off`, `shadow` or `live`).

  A product version, once stored, never changes.

- **Demo seed** (`pnpm --filter @whitebank-lending/api db:seed`, also run by the test global setup) for `PL` v1 in the Phase 1 tenant. It is separate from migrations, can run again, and refuses production. It uses the prototype's figures:
  - "Personal loan", core product `SIM-PL`;
  - ₱20,000–₱500,000 over 6–36 months;
  - rates A 14.40, B 16.80, C 19.20, D 21.60, E 24.00 (percent a year; the prototype's monthly add-on rates × 12);
  - a fixed fee of ₱1,500.00;
  - an auto-approval limit of ₱300,000.00;
  - automation `live`.
- **`GET /v1/products`** lists the latest published version of each of the caller's tenant's products. **`GET /v1/products/{code}`** returns one, or a 404 problem. Amounts, the fee and rates are decimal strings. Both routes are open to every staff role. Channel callers get access in a follow-up once #10 lands.
- **`ProductsService`**, exported from `products/index.ts`:
  - `list(tenantId)`;
  - `getPublished(tenantId, code)`, which returns the latest published version;
  - `getVersion(tenantId, code, version)`, so a pinned application reads the exact version it started on.

## Capabilities

### New Capabilities

- `products-loan-products`: published, versioned loan products per tenant (core product reference, amount and tenor ranges, per-grade rates, fee, auto-approval limit, automation setting); reading them over HTTP and through `ProductsService`; reading a pinned version; tenant isolation; the synthetic `PL` v1 demo seed, which never runs in production.

### Modified Capabilities

None.

## Impact

- **Nest modules:** new `products` module (ADR-0001 R1: created by the first change that needs it), registered in `app.module.ts`. It imports only `platform`'s public auth decorators and `common/money`. No other module changes.
- **API contract:** two new GET routes; `openapi.json` regenerated.
- **Database:** new tables `loan_products` and `loan_product_rates`, both with `tenant_id` (ADR-0002 R1), money and rates as `numeric` (ADR-0003 R2). One migration creates the tables; it writes no rows.
- **Dependencies:** none.
- **Follow-up issue:** open both GET routes to channel tokens, blocked by #10 and #11.

## Out of scope

- Configurator UI, drafts, maker-checker publish and rollback (`LND-PC-005`); export and import (`LND-PC-007`).
- Channels, eligibility, documents, workflow and approval matrix on the product (rest of `LND-PC-001`).
- Pricing by segment or channel, promotional rates, percent or per-grade fees, and limits checked against the core product (rest of `LND-PC-002`).
- Form fields (`LND-PC-003`), document checklists (`LND-PC-004`), eligibility pre-check (`LND-PC-008`), secured-loan attributes (`LND-PC-009`).
- The automation kill switch and shadow-mode behaviour (PRD 7.5). This change only stores the setting.
- Channel-client access to the routes (#10 follow-up).
