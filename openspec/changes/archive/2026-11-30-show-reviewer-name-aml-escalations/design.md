## Context

`AmlEscalationsService.review` writes `reviewedBy: staff.username` (`apps/api/src/compliance/aml-escalations.service.ts:70`), and the demo seed copies `staff_users.username` into `reviewed_by` (`apps/api/src/db/seed.ts:369`). The staff screen prints `reviewedBy` as is. Workflow (`recommendedByName`, `decidedByName`, activity `actor`) and booking (`makerName`, `checkerName`) store `staff.displayName` as a snapshot at the time of the action.

## Goals / Non-Goals

**Goals:** the AML escalations list, the review response and the screen show the reviewer's display name, for new reviews and for the seeded exported escalation.

**Non-Goals:** backfilling rows reviewed before this change; renaming the API field; any other module.

## Decisions

1. **Store `staff.displayName` in the existing `reviewed_by` column and `reviewedBy` field.** It is a snapshot taken at review time, like workflow and booking, and `reviewed_by_user_id` stays as the reference. Why: the smallest change, with no migration and no API shape change. Only the OpenAPI description changes, from "Reviewer's username" to "Reviewer's display name".
2. **Leave already-reviewed rows as is.** The demo seed resets both demo escalations on every run, so the demo shows names after the next seed. Any other row reviewed before the deploy keeps its username. Why: the issue asks for no data migration, and ADR-0008 keeps demo data in the seed. The PR says that old rows are left as is.
3. **The seed selects `u."display_name"` instead of `u."username"`** in the existing `staff_users` join for the `compliance` user, so the seeded reviewer follows the seeded staff name (`Diane Yu`).
4. **Spec-correcting change, not a bug-only fix.** The current spec says "the reviewer's username" and "reviewer `compliance`", so the spec is wrong and is corrected here.

## Rejected

- **A new `reviewed_by_name` column and API field next to the username.** It needs a migration and a contract change, and nothing reads the username.
- **A backfill migration from `staff_users.display_name` via `reviewed_by_user_id`.** Not needed for the demo environment (the seed resets it), and it was declined in the grill.
- **Bug path with no OpenSpec change.** It would leave the spec contradicting the code.

## Risks / Trade-offs

- [Mixed values: old rows keep a username, new rows hold a name] → Accepted for a demo-only deployment. The PR states it.
- [A display name changes after review] → The snapshot keeps the name at review time, the same as workflow and booking history.
