# Design

## Context

No `products` module exists. `common/events.ts` already carries `productCode` and `productVersion` on `ApplicationSubmitted`, and the simulated core (#5) quotes core product `SIM-PL` (add-on) from a nominal annual rate. The prototype's `PRODUCTS.PL` and `GRADE_RATE` give the figures. Staff auth (#7) supplies the tenant through `@CurrentStaff()` (ADR-0006 R5). Channel auth (#10) is being proposed in parallel and does not block this issue. Requirements are in `specs/products-loan-products/spec.md`. Every decision below was settled in the #11 grill.

## Goals / Non-Goals

**Goals:**

- One read path for product terms that #16, #18 and #20 call in-process, including a version-exact lookup for pinning.
- The seeded `PL` v1 covers F1 (₱150,000) and F2's counter-offer (₱120,000 / 36 months), and its core code quotes in the simulated core.

**Non-Goals:**

- Writing products through the API: no drafts, maker-checker publishing or rollback (`LND-PC-005`).
- Kill switch and shadow-mode behaviour (PRD 7.5).
- Channel-token access (follow-up after #10).

## Decisions

### Files

| File (under `apps/api/src/products/`) | Holds                                                                                                     |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `loan-product.entity.ts`              | `LoanProduct` and `LoanProductRate` entities, with `@Check` constraints                                   |
| `products.service.ts`                 | `ProductsService` (`list`, `getPublished`, `getVersion`), the `ProductTerms` type and `RiskGrade`         |
| `products.controller.ts`              | `ProductsController` and its response DTOs                                                                |
| `products.module.ts`                  | `ProductsModule`, which exports `ProductsService`                                                         |
| `index.ts`                            | Public surface: `ProductsModule`, `ProductsService`, `type ProductTerms`, `type RiskGrade`, `RISK_GRADES` |

Migration (`apps/api/src/db/migrations/`): `<ts>-CreateLoanProducts.ts`, generated, schema only. Demo seed: `apps/api/src/db/seed.ts` exports `seedDemoData(dataSource)` (throws when `NODE_ENV=production`; one transaction; `ON CONFLICT DO NOTHING`, so it can run again) and runs as a script through `db:seed`. `apps/api/test/global-setup.ts` calls it after the migrations. Tests go in `apps/api/test/products-loan-products.e2e-spec.ts`.

### Tables

`loan_products`:

- `id` (uuid, primary key, `gen_random_uuid()`) and `tenant_id` (uuid, not null);
- `code` (text) and `version` (int), unique on (`tenant_id`, `code`, `version`);
- `name` and `core_product_code` (text);
- `min_amount`, `max_amount`, `fee` and `auto_approval_limit`, all `numeric(18,2)`;
- `min_tenor_months` and `max_tenor_months` (int);
- `automation` (text);
- `created_at` (timestamptz, default now).

CHECK constraints:

- `automation IN ('off','shadow','live')`;
- `0 < min_amount <= max_amount`;
- `1 <= min_tenor_months <= max_tenor_months <= 360` (the core's tenor limit);
- `fee >= 0` and `auto_approval_limit >= 0`.

`loan_product_rates` has primary key (`product_id`, `grade`), plus:

- `tenant_id` (uuid, not null);
- `product_id`; (`product_id`, `tenant_id`) is a foreign key to `loan_products(id, tenant_id)` (backed by a unique constraint on that pair) with `ON DELETE CASCADE`, so a rate can only belong to a product of its own tenant;
- `grade` (text, CHECK `IN ('A','B','C','D','E')`);
- `annual_rate` (`numeric(9,6)`, CHECK `>= 0`).

Both use `numericTransformer` from `common/money`.

### Service

```ts
type RiskGrade = 'A' | 'B' | 'C' | 'D' | 'E';
interface ProductTerms {
  code: string;
  version: number;
  name: string;
  coreProductCode: string;
  minAmount: Decimal;
  maxAmount: Decimal;
  minTenorMonths: number;
  maxTenorMonths: number;
  fee: Decimal;
  autoApprovalLimit: Decimal;
  automation: 'off' | 'shadow' | 'live';
  rates: { grade: RiskGrade; annualRate: Decimal }[]; // A to E
}
list(tenantId): Promise<ProductTerms[]>                        // latest version per code, by code
getPublished(tenantId, code): Promise<ProductTerms | null>     // highest version
getVersion(tenantId, code, version): Promise<ProductTerms | null>
```

Every query filters by `tenant_id` (ADR-0002 R1). The service maps entities to `ProductTerms`, so no entity crosses the module boundary (ADR-0001 R2). `null` lets each caller pick its own error: the controller returns 404, and intake (#16) will return 422. `list` loads the tenant's rows ordered by code and descending version, then keeps the first row per code (`ponytail:` comment: this loads every version; switch to `DISTINCT ON` when a tenant has many versions).

### HTTP

`ProductsController` under `products`, with `@Roles(...STAFF_ROLES)` like `CalendarController`.

- `GET /v1/products` returns `ProductDto[]`.
- `GET /v1/products/:code` returns `ProductDto`, or `NotFoundException` (a 404 problem through the global filter).

`ProductDto` has the same fields as `ProductTerms`. Amounts, the fee and the limit go through `formatMoney`. Each rate is `d.toFixed(Math.max(2, d.decimalPlaces()))`, so `14.400000` from the column becomes `"14.40"` and `14.125` stays `"14.125"`. Every field has an explicit `@ApiProperty` (ADR-0004 R3).

### Decisions

- **Seed PL v1 from the prototype** (₱20,000–₱500,000, 6–36 months, grades A–E). Why: these are the team's agreed demo figures. They cover F1 and F2, and A–E matches #13's grades.
- **Rates are nominal percent a year** (prototype monthly add-on × 12: 14.40, 16.80, 19.20, 21.60, 24.00). Why: `CoreBankingClient.quote` takes `annualRate` in that unit, so #20 passes the rate straight through.
- **Core product code `SIM-PL`.** Why: the simulated core only knows `SIM-PL` and `SIM-HL`, so the prototype's `CORE-PL-01` would fail #20's quotes with `CoreProductNotFound`.
- **One fixed fee, ₱1,500.00.** Why: the issue scopes a fixed fee, and a peso amount drops straight into the disclosure (#20). Percent and per-grade fees wait for the configurator.
- **`autoApprovalLimit` on the product (₱300,000.00).** Why: the prototype edits it on the product's pricing tab, and #18 refers amounts above it, so #18 reads it here instead of inventing its own place.
- **`automation` stored, PL seeded `live`, no kill switch.** Why: F1 requires straight-through approval and the data is synthetic. This knowingly departs from PRD 7.5, which says products launch off or in shadow mode. The kill switch and shadow behaviour belong to a later decisioning issue.
- **Every staff role may read products; channel access comes in a follow-up issue blocked by #10 and #11.** Why: #10 defines how channel tokens are told apart, and it is not merged. #16 reads products in-process, so it does not wait on HTTP channel access. The prototype `NAV` limits the `products` screen to risk, admin and compliance, but that is the configurator; the `new-app` screen used by branch and officer staff also shows product names and ranges, so reading is wider than configuring.
- **Every row is a published, immutable version; there is no status column.** `getPublished` takes the highest version and `getVersion` takes an exact one. Why: nothing writes drafts yet. PC-005 adds draft and review states when it needs them.
- **Rates in a child table, `numeric(9,6)`.** Why: ADR-0003 R2 requires `numeric` for rates, which a JSON column would not give. The JSON form keeps at least 2 decimals and never rounds away stored precision.
- **`PL` v1 is a demo seed script, not a migration (decided after review on PR #35).** Why: anything that runs migrations in production would otherwise give the real tenant a synthetic, auto-approving product with made-up rates and fees. Migrations keep schema and real reference data only. The seed refuses `NODE_ENV=production` and uses `ON CONFLICT DO NOTHING`, so dev, demos and tests can run it repeatedly. The existing persona and tenant seed migrations move the same way in a separate chore issue with an ADR.
- **Service lookups take the tenant as their first argument.** Why: ADR-0006 R5. Callers pass `staff.tenantId`, or the event's `tenantId`.

### Rejected

- **Prototype core code `CORE-PL-01`.** The simulated core does not know it, so offers would fail.
- **The prototype's 2% processing fee, waived for grade A.** That is percent and per-grade fee logic, which the issue scopes out.
- **The auto-approval limit in #18's rule set.** It would split product terms across two modules, against the prototype.
- **Seeding automation `off` or `shadow`.** F1 could not auto-approve. A kill switch now would be unrequested scope.
- **Waiting for #10 to serve channel callers.** #10 does not block this issue, and #16 does not need the HTTP route.
- **A `status` column (draft, published, archived) now.** It has no writer until PC-005.
- **A seed migration for `PL` v1 (the original plan).** Production would get the demo product. A migration that skips itself in production would record itself as applied while doing nothing, so the migration history would mean different things per environment.
- **Rates as a JSON object, or five rate columns.** JSON breaks ADR-0003 R2. Five columns would hard-code the grade set into the schema.
- **Rates as `toFixed(2)`.** It would silently round a rate like 14.125.
- **`getPublished` throwing 404.** A 404 is wrong for intake, which needs 422.

## Risks / Trade-offs

- [Seeded `live` automation outlives the demo] → `design.md` records it as a PRD 7.5 departure. The kill-switch issue revisits the default.
- [Other tests add products to the Phase 1 tenant and break "contains PL only"] → Tests add products only to fresh random tenants. The Phase 1 tenant keeps the seed alone.
- [`list` loads every version] → acceptable at one product; `ponytail:` comment names the upgrade.

## Migration Plan

One new migration, applied by `migration:run` and by the test global setup. Development and demo environments then run `db:seed`; production never does. Rollback: `down` drops `loan_product_rates` and `loan_products`. Nothing else depends on them yet.

## Open Questions

None.
