# Design

## Context

The decision pipeline (#18) publishes `ScreeningMatchFound` after it stores a decision record with an AML match. The payload carries the application id, the decision record id as `screeningResultId`, list type `sanctions` and the matches, but no display name. Nothing subscribes to it: workflow deliberately left the escalation to compliance. There is no `compliance` module. The staff `aml` route exists in `NAV` (compliance only) and falls through to the "Not in this release" placeholder. Staff auth (`@Roles`, `@CurrentStaff`, ADR-0006 R4: compliance may call any GET, other methods only where `@Roles()` names it) is in `platform`. `workflow` (#15) is the pattern for an event-driven module with a list endpoint, demo seed and staff screen. Requirements are in `specs/compliance-aml-escalations/spec.md`.

## Goals / Non-Goals

**Goals:**

- Every screening match opens exactly one escalation that compliance can list and review (F6 steps 01 and 04).
- Review records who reviewed and when, and marks the escalation exported to the AML system, clearly simulated.

**Non-Goals:**

- A real AML export, suspicious-activity reports, pre-disbursement screening (#23), clearing as a false positive.
- A link to the case screen (#19), the nav badge, pagination and filters.

## Decisions

Grill answers (#25), each with its reason:

1. **`displayName` is added to `ScreeningMatchFound`.** The pipeline has it from `ApplicationSubmitted`, ADR-0005 R5 allows an additive field named by the proposal, and it keeps compliance free of lookups into other modules.
2. **Status codes `open` and `exported`**, the same in the API. The staff app labels them Open and Exported to AML system (simulated). The DTO description says the export is simulated (`LND-IH-008`).
3. **Review errors:** an already `exported` escalation gets 409, an unknown or other tenant's id gets 404. The request has no body.
4. **Reviewer:** the signed-in user's id and username are stored. The API returns `reviewedBy` (username) and `reviewedAt`.
5. **Uniqueness:** one escalation per (`tenant_id`, `screening_result_id`), so the same event twice opens one escalation, while a later pre-disbursement screening (#23) can open a second escalation for the same application.
6. **No case link yet.** The row shows the application id as plain monospace text; #19 adds the case screen and can turn it into a link. A comment on #19 says so.
7. **Review button on the screen**, as in the prototype, so F6 step 04 can be done in the staff app. Compliance's "Read-only access" notice stays: the prototype allows this action for the read-only role.
8. **Demo seed:** two escalations, `Synthetic Applicant Six` (open) and `Synthetic Applicant Seven` (exported), with fixed ids. The seed resets both to their seeded state on every run, so the Playwright review test (which runs after the seed) always finds Six open.
9. **List shape:** every escalation of the tenant, newest opening first, a plain array, no filter and no tabs, as the prototype shows.
10. **Roles:** `@Roles('compliance')` only, following `NAV` for `aml`. Admin gets 403 too.

### Files

| File                                                       | Holds                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `apps/api/src/common/events.ts`                            | `ScreeningMatchFound.displayName`                                                       |
| `apps/api/src/decisioning/decision-pipeline.service.ts`    | Publishes `displayName: p.displayName`                                                  |
| `apps/api/src/compliance/aml-escalation.entity.ts`         | `AmlEscalation`, `AML_ESCALATION_STATUSES`, `AmlEscalationStatus`                       |
| `apps/api/src/compliance/aml-escalations.service.ts`       | The `ScreeningMatchFound` subscription, `list(tenantId)`, `review(tenantId, staff, id)` |
| `apps/api/src/compliance/aml-escalations.controller.ts`    | The two routes and their DTOs                                                           |
| `apps/api/src/compliance/compliance.module.ts`, `index.ts` | `ComplianceModule`; public surface is the module only                                   |
| `apps/api/src/db/migrations/<ts>-CreateAmlEscalations.ts`  | Generated; schema only                                                                  |
| `apps/api/src/db/seed.ts`                                  | The two demo escalations                                                                |
| `apps/api/test/compliance-aml-escalations.e2e-spec.ts`     | API Scenarios                                                                           |
| `apps/api/test/decisioning-decision-pipeline.e2e-spec.ts`  | The modified sanctions Scenario's `displayName` assertion                               |
| `apps/staff/app/(shell)/aml/page.tsx`, `loading.tsx`       | The screen and its review server action                                                 |
| `apps/staff/e2e/compliance-aml-escalations.spec.ts`        | Screen Scenarios                                                                        |

### Table

`aml_escalations`:

- `id` (uuid primary key, `gen_random_uuid()`) and `tenant_id` (uuid, not null);
- `application_id` (uuid, not null). No foreign key: intake's and decisioning's tables belong to other modules;
- `screening_result_id` (uuid, not null), unique on (`tenant_id`, `screening_result_id`);
- `display_name` (text), `list_type` (text, CHECK `IN ('sanctions','pep','watchlist')`);
- `matches` (jsonb, not null): `[{ listName, summary }]`, as the event carries them;
- `status` (text, CHECK `IN ('open','exported')`);
- `opened_at` (timestamptz, the event's `occurredAt`);
- `reviewed_by_user_id` (uuid, nullable), `reviewed_by` (text, nullable, the username), `reviewed_at` (timestamptz, nullable);
- CHECK `CHK_aml_escalations_review`: `(status = 'open') = (reviewed_at IS NULL AND reviewed_by IS NULL AND reviewed_by_user_id IS NULL)`, so an exported row always has its reviewer and an open one never does. `reviewed_by_user_id` has no foreign key: `staff_users` belongs to `platform`;
- index on (`tenant_id`, `opened_at`).

### Event handling

- `AmlEscalationsService.onModuleInit` subscribes to `ScreeningMatchFound` as `compliance.aml-escalations`. Each handler run is kept in a `Set` until it settles, and `beforeApplicationShutdown` awaits them, as `decisioning` does, so an in-flight insert finishes before TypeORM closes.
- **Open:** `INSERT … ON CONFLICT (tenant_id, screening_result_id) DO NOTHING`, with the tenant from `event.tenantId` (ADR-0005 R1). One insert, so no transaction and no queue.

### HTTP

- `@Controller('compliance/aml-escalations')`, version 1 by default, `@Roles('compliance')` on the class.
- `AmlEscalationDto`: `id`, `applicationId`, `displayName`, `listType` (enum), `matches` (`AmlMatchDto[]`: `listName`, `summary`), `status` (enum, described as "exported means exported to the AML system, simulated"), `openedAt`, `reviewedBy` (nullable), `reviewedAt` (nullable).
- `GET /` returns `AmlEscalationDto[]`, newest `opened_at` first.
- `POST /:id/review` takes `ParseUUIDPipe` (400 for a malformed id) and `@HttpCode(200)`. It runs one statement: `UPDATE … SET status = 'exported', reviewed_by_user_id, reviewed_by, reviewed_at = now() WHERE id AND tenant_id AND status = 'open' RETURNING *`. A row back → 200 with it. No row → `existsBy({ tenantId, id })` decides 409 (`ConflictException('Escalation already reviewed')`) or 404 (`NotFoundException('Escalation not found')`). The conditional update makes two concurrent reviews safe: one wins, the other gets 409.

### Staff screen

- `app/(shell)/aml/page.tsx`: a server component. `requireRoute('aml')`, then `authed().GET('/v1/compliance/aml-escalations')`. `PageHeader` with the prototype description ("Screening matches escalated from cases. Export to the bank's AML system after review.") and a plain `<table>` with columns Name, Application, Match, Status, Reviewed and an action column.
- Match: one line per match, `listName · summary`. Status: a pill, red for Open, green for Exported to AML system (simulated), in the same classes as `StagePill`. Reviewed: `reviewedBy` and the time in `Asia/Manila`, as on the `apps` page; empty while open.
- Button: a `<form action={review}>` with a hidden `id` and a submit button "Mark reviewed and export". `review` is a `'use server'` function in the page: it calls `authed().POST('/v1/compliance/aml-escalations/{id}/review')` and then `revalidatePath('/aml')`. A 409 or 404 needs no message: the re-rendered list already shows the current state. Any other failure throws, as the GET does.
- `loading.tsx` re-exports `../loading`.
- Empty state: "No AML escalations".

### Demo seed

| Display name              | Application id                         | Screening result id                    | Status   | Match                                                          | Opened (+08:00)  | Reviewed                       |
| ------------------------- | -------------------------------------- | -------------------------------------- | -------- | -------------------------------------------------------------- | ---------------- | ------------------------------ |
| Synthetic Applicant Six   | `00000000-0000-4000-8000-00000000c006` | `00000000-0000-4000-8000-0000000a0006` | open     | `OFAC SDN (simulated)` · `94% name match (synthetic)`          | 2026-11-26 07:55 |                                |
| Synthetic Applicant Seven | `00000000-0000-4000-8000-00000000c007` | `00000000-0000-4000-8000-0000000a0007` | exported | `UN sanctions list (simulated)` · `71% name match (synthetic)` | 2026-11-25 11:20 | `compliance`, 2026-11-25 13:00 |

Each row is inserted with `ON CONFLICT (tenant_id, screening_result_id) DO UPDATE SET status, reviewed_by_user_id, reviewed_by, reviewed_at = EXCLUDED.*`, so a run restores them. Seven's `reviewed_by_user_id` is the seeded `compliance` user's id, selected by username in the same statement. The application ids continue the demo cases' numbering but have no case: these applicants were never submitted through intake.

## Rejected

- **Compliance subscribing to `ApplicationSubmitted` for names:** a second table and a race between the two events, for a field the publisher already has.
- **Reading names from workflow's cases:** couples compliance to workflow's internals and needs a new export.
- **Storing the status as display text:** labels are the UI's job, as with case stages.
- **Unique per application:** would stop #23's pre-disbursement screening from opening its own escalation.
- **Linking to a guessed `/case/...` route:** a dead link until #19 lands, and #19 has not chosen its route.
- **API-only review:** F6 step 04 would have no way through the staff app.
- **Seeding a channel client with a known secret so Playwright can submit the F6 persona:** a credential in the repo.
- **Playwright review test without a reset:** a second run would find no open escalation.
- **Read-then-update review:** two concurrent reviews could both succeed and overwrite the reviewer.

## Risks / Trade-offs

- [An event is lost between commit and delivery (ADR-0005)] → A sanctions decline has no escalation. The upgrade path is ADR-0005's outbox or sweeper.
- [Re-seeding reopens Six in a dev database] → Demo data only; the seed is refused in production.
- [Playwright test order] → "Compliance marks an escalation reviewed and exported" changes Six, so it stays after "AML escalations shows open and exported escalations" in the file (workers: 1).
- [No pagination] → The list grows with matches; a cursor arrives when volumes need it.

## Migration Plan

One additive migration (`CreateAmlEscalations`). Rollback is its `down`. No data migration: escalations start from the next screening match, and demo data comes from the seed.
