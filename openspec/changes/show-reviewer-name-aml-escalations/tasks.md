# Tasks

## 1. Contracts

- [ ] 1.1 In `apps/api/src/compliance/aml-escalations.controller.ts` change the `reviewedBy` `@ApiProperty` description to "Reviewer's display name; null while open" and its `example` to `Diane Yu`, then regenerate `apps/api/openapi.json` with `openapi:emit` (design Decision 1). Verify: the openapi diff shows only that description and example.

## 2. API

- [ ] 2.1 `AmlEscalationsService.review` stores `reviewedBy: staff.displayName`; `reviewedByUserId` stays `staff.userId` (design Decision 1). Verify: 2.3.
- [ ] 2.2 In `apps/api/src/db/seed.ts` `seedEscalation`, select `u."display_name"` instead of `u."username"` for `reviewed_by` (design Decision 3). Verify: 2.3.
- [ ] 2.3 In `apps/api/test/compliance-aml-escalations.e2e-spec.ts`: `Compliance lists the demo escalations` expects reviewer `Diane Yu` for Seven; `Review records status, reviewer and time` and `Reviewing an exported escalation is refused` expect the signed-in user's display name (`Synthetic user`) as reviewer; `Demo seed restores the demo escalations` also expects Seven `exported` with reviewer `Diane Yu`. Verify: the file passes.

## 3. Staff app

- [ ] 3.1 In `apps/staff/e2e/compliance-aml-escalations.spec.ts`, `AML escalations shows open and exported escalations` expects `Diane Yu` on the Seven row, and `Compliance marks an escalation reviewed and exported` expects `Diane Yu` and a review time on the Six row after review. No page change (`aml/page.tsx` already prints `reviewedBy`). Verify: the file passes.

## 4. Docs and checks

- [ ] 4.1 Grep `docs/` for the AML reviewer described as a username, and update anything stale. Verify: grep shows nothing stale.
- [ ] 4.2 Run `pnpm format:check`, `pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: all pass.
