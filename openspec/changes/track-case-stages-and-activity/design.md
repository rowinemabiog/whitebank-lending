# Design

## Context

No `workflow` module exists. `common/events.ts` defines the domain events and their payloads, and the `EventBus` delivers them in-process, at most once, with no tenant filter (ADR-0005 R1). Nothing publishes `ApplicationSubmitted` yet: intake (#16) is built in parallel. So the e2e tests publish through `app.get(EventBus)`, and the staff screen relies on seeded cases. Staff auth (`@Roles`, `@CurrentStaff`) is in `platform` (ADR-0006). The staff app has only the shell, with no shadcn and no `components/ui`. Requirements are in `specs/workflow-case-tracking/spec.md`. Every decision below was settled in the #15 grill.

## Goals / Non-Goals

**Goals:**

- Every application that intake submits becomes a case whose stage follows F1 and F6 through the domain events, with a full system activity trail (`LND-WF-011`).
- Staff in the `apps` NAV roles see their tenant's cases by In progress, Closed and All.

**Non-Goals:**

- Configurable stages per product, queues, assignment, SLA, withdrawal and expiry.
- Staff-initiated transitions and the case screen.
- Pagination and tab counts.

## Decisions

Grill answers (#15), each with its reason:

1. **Stage mapping** is the one in the spec's "Decisions move the case" and "Acceptance, signing and booking move the case" requirements. Closed means `declined` or `disbursed`. The prototype's Checks and Approval stages are left out because no event drives them.
2. **Guarded transitions.** Each event moves the case only from its listed stages; a mismatch or a missing case changes nothing and logs a warning. `DecisionMade` is also allowed from `review`, so a later human decision on a referred case reuses the same event. Applying events blindly would let a late or duplicate event (for example a second `DecisionMade`) rewind a case.
3. **`ScreeningMatchFound` is not subscribed.** The decline that follows it is what moves the stage. The AML escalation belongs to compliance.
4. **Activity row:** `actor` text (`System`), a fixed English `action` per transition, the event's `occurredAt`, stage before and after, and the event id. No reason codes and no personal data go in `action`.
5. **`GET /v1/cases/{id}`** returns the case and its activity, so the `LND-WF-011` Scenario is tested through the API and not with SQL.
6. **List response** is a plain array, as `GET /v1/products` is. The default status is `open`. There are no tab counts and no pagination.
7. **Columns:** Applicant (name and application id), Product (name and channel), Amount (whole pesos and tenor), Stage, Submitted. `tenor_months` and `product_version` are stored as well. The product name is resolved at read time through `ProductsService.list`. Rows don't link anywhere.
8. **Demo seed:** five cases named `Synthetic Applicant One` to `Five` in `db/seed.ts`. The Playwright API server runs the seed.
9. **UI primitives:** small Tailwind components in `components/` using the existing tokens. Tabs are links (`?status=`), so the page stays a server component. No shadcn.

### Files

| File                                                  | Holds                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `apps/api/src/workflow/case.entity.ts`                | `Case` and `CaseActivity` entities, the `CaseStage` union and `CASE_STAGES`, `CLOSED_STAGES` |
| `apps/api/src/workflow/cases.service.ts`              | Event subscriptions, the transition table, `list(tenantId, status)`, `get(tenantId, id)`     |
| `apps/api/src/workflow/cases.controller.ts`           | `GET /v1/cases`, `GET /v1/cases/{id}`, the query DTO and response DTOs                       |
| `apps/api/src/workflow/workflow.module.ts`            | `WorkflowModule` (imports `ProductsModule`)                                                  |
| `apps/api/src/workflow/index.ts`                      | Public surface: `WorkflowModule`, `type CaseStage`                                           |
| `apps/api/src/db/migrations/<ts>-CreateCases.ts`      | Generated; schema only                                                                       |
| `apps/api/src/db/seed.ts`                             | Adds the five demo cases and their activity                                                  |
| `apps/api/test/workflow-case-tracking.e2e-spec.ts`    | API Scenarios                                                                                |
| `apps/staff/app/(shell)/apps/page.tsx`, `loading.tsx` | The screen                                                                                   |
| `apps/staff/components/tabs.tsx`, `stage-pill.tsx`    | Link tabs; stage pill with the prototype `STAGE_CLS` tones                                   |
| `apps/staff/e2e/workflow-case-tracking.spec.ts`       | Screen Scenarios                                                                             |

### Tables

`cases`:

- `id` (uuid primary key, `gen_random_uuid()`) and `tenant_id` (uuid, not null);
- `application_id` (uuid, not null), unique on (`tenant_id`, `application_id`). There is no foreign key: intake's table belongs to another module;
- `display_name` (text), `product_code` (text), `product_version` (int), `amount` (`numeric(18,2)`, `numericTransformer`), `tenor_months` (int);
- `channel` (text, CHECK `IN ('mobile','web','branch','email_file')`);
- `stage` (text, CHECK in the eight stages);
- `submitted_at` (timestamptz, the event's `occurredAt`) and `updated_at` (timestamptz, default now);
- index on (`tenant_id`, `submitted_at`).

`case_activity`:

- `id` (bigint identity primary key, never exposed: activity is ordered by `occurred_at`, then `id`, so two entries in the same millisecond keep insertion order) and `tenant_id` (uuid, not null);
- `case_id`, where (`case_id`, `tenant_id`) is a foreign key to `cases(id, tenant_id)` (backed by a unique constraint on that pair), `ON DELETE CASCADE`. This is the same tenant-safe pattern as `loan_product_rates`;
- `actor` (text), `action` (text), `occurred_at` (timestamptz);
- `stage_before` (text, nullable) and `stage_after` (text), both CHECKed against the stages;
- `event_id` (uuid, nullable: seeded rows and future staff actions have none);
- index on (`case_id`, `occurred_at`).

Stages are stored as snake case (`pending_checker`), the same in the API. The staff app maps each one to its label (Pending checker).

### Activity actions

| Transition           | Action                                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| created              | `Application submitted from <channel>` (mobile app, web app, branch, email or file) |
| to `offer`           | `Approved; offer ready`                                                             |
| to `review`          | `Referred for review`                                                               |
| to `declined`        | `Declined`                                                                          |
| to `documentation`   | `Offer accepted`                                                                    |
| to `booking`         | `Agreement signed`                                                                  |
| to `pending_checker` | `Booking submitted for checker`                                                     |
| to `disbursed`       | `Loan booked in core`                                                               |

### Event handling

- `CasesService.onModuleInit` subscribes to the six events other than `ScreeningMatchFound`, as subscriber `workflow.cases`.
- **Order.** The bus emits in publish order, but async handlers can interleave: a `DecisionMade` could be handled before the `ApplicationSubmitted` insert commits, and would then be dropped. Every handler call therefore goes through one promise chain in the service: `this.queue = this.queue.then(() => handle(e))`. Its result goes back to the bus, which logs failures, and the chain swallows them so one failure doesn't block the next event. A `ponytail:` comment names the ceiling: one global queue, upgraded to a queue per application if throughput matters.
- **Shutdown.** `beforeApplicationShutdown` returns the queue, so in-flight transitions finish before TypeORM closes the connection in `onApplicationShutdown`.
- **Create:** in one transaction, `INSERT … ON CONFLICT (tenant_id, application_id) DO NOTHING RETURNING id`. Only if a row comes back, insert the creation activity.
- **Transition:** in one transaction, `SELECT … FOR UPDATE` the case by (`event.tenantId`, `applicationId`). If it is missing or its stage is not in `from`, log `Logger('workflow').warn(\`event ${id} ${name} ignored: case ${stage ?? 'not found'}\`)`and stop. Otherwise update`stage`and`updated_at`, and insert the activity with stage before and after.
- The tenant always comes from `event.tenantId`, never from the payload (ADR-0005 R1).

### HTTP

- `@Controller('cases')` (version 1 through the global default, as the other controllers do) with `@Roles('branch', 'officer', 'approver')`. Compliance gets GET through ADR-0006 R4.
- `ListCasesQuery { @IsOptional() @IsIn(['open','closed','all']) status?: 'open'|'closed'|'all' }`.
- `CaseDto`: `id`, `applicationId`, `displayName`, `productCode`, `productVersion`, `productName`, `amount` (decimal string), `tenorMonths`, `channel`, `stage`, `submittedAt`, `updatedAt`. `CaseDetailDto` extends it with `activity: CaseActivityDto[]`, where `CaseActivityDto` has `actor`, `action`, `occurredAt`, `stageBefore` (nullable) and `stageAfter`.
- `GET /v1/cases/{id}` takes `ParseUUIDPipe`, which gives a 400 for a malformed id. Unknown ids and other tenants' cases get a `NotFoundException`.
- `productName` comes from one `ProductsService.list(tenantId)` call per request, mapped by code, falling back to the code. The latest version's name is used; a `ponytail:` comment notes that names that change by version would need `getVersion`.

### Staff screen

- `app/(shell)/apps/page.tsx`: a server component. It does the role check through `requireRoute('apps')`, a helper in `lib/session.ts` that holds the check `[route]/page.tsx` had, and which that page now uses as well. It reads `searchParams.status` (default `open`), calls `authed().GET('/v1/cases', { params: { query: { status } } })`, and renders `PageHeader` (group Applications, title All applications, the prototype description), `Tabs` and a plain `<table>`.
- `loading.tsx` re-exports `../loading`, as `[route]` does.
- Amount: `Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 })` on the decimal **string**, so money never becomes a JS `number` (ADR-0003 R2). Submitted: `Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })`.
- Channel labels: `mobile` is Mobile app, `web` is Web app, `branch` is Branch, `email_file` is Email or file.
- `StagePill` tones follow the prototype's `STAGE_CLS`: info for Submitted, Offer, Documentation and Booking; warn for Review and Pending checker; ok for Disbursed; bad for Declined.

### Demo seed

These five cases go into the Phase 1 tenant, each with a fixed application id, so the seed can run again. In the seed's one transaction, each case is inserted with `ON CONFLICT DO NOTHING RETURNING id`, and its activity rows are inserted only when a row comes back. The action text comes from the workflow module's `index.ts` (`CASE_ACTIONS`, `submittedAction`), so seed and events cannot drift:

| Display name              | Stage     | Product | Amount    | Tenor | Channel | Submitted (+08:00) |
| ------------------------- | --------- | ------- | --------- | ----- | ------- | ------------------ |
| Synthetic Applicant One   | submitted | PL v1   | 150000.00 | 24    | mobile  | 2026-11-25 09:12   |
| Synthetic Applicant Two   | review    | PL v1   | 200000.00 | 36    | web     | 2026-11-25 08:40   |
| Synthetic Applicant Three | offer     | PL v1   | 80000.00  | 12    | mobile  | 2026-11-24 14:05   |
| Synthetic Applicant Four  | declined  | PL v1   | 50000.00  | 12    | web     | 2026-11-24 10:00   |
| Synthetic Applicant Five  | disbursed | PL v1   | 120000.00 | 24    | branch  | 2026-11-23 15:00   |

Activity follows the transition table up to each case's stage, one minute apart.

`playwright.config.ts`: the API webServer command runs `node dist/db/seed.js` after `migration:run`.

## Rejected

- **Applying events whatever the current stage:** a late or duplicate event could move a case backwards.
- **Subscribing to `ScreeningMatchFound` to log activity:** not needed for the stage, and the AML escalation is compliance's capability.
- **Testing activity by querying `case_activity` directly:** a case detail endpoint is cheap and is needed by the case screen anyway.
- **`{ items, counts }` list response:** not consistent with `GET /v1/products`, and counts arrive with queues.
- **Storing product name on the case:** a duplicate of product data; one `list` call per request is cheap.
- **Seeding the prototype's people names:** synthetic names only (PRD 9.5).
- **Installing shadcn now:** two small components don't justify a new dependency and a generator setup.
- **A foreign key to intake's applications table:** modules don't share tables (ADR-0001), and intake isn't merged.
- **Handlers without a serial queue:** back-to-back events (the pipeline's normal case) could run out of order and drop the decision.

## Risks / Trade-offs

- [An event is lost between commit and delivery (ADR-0005)] → The case stays at its last stage or is never created. The upgrade path is ADR-0005's outbox or sweeper; this change keeps the `on` contract.
- [One global handler queue] → Throughput is bounded by sequential DB writes, which is fine for Phase 1 volume. Upgrade to a queue per application.
- [No pagination] → The list grows with the tenant. A cursor arrives with queues (`LND-WF-002`).
- [Product name from the latest version] → A renamed product shows its new name on old cases.

## Migration Plan

One additive migration (`CreateCases`). Rollback is its `down`. No data migration: cases start from the next submitted application, and demo data comes from the seed.
