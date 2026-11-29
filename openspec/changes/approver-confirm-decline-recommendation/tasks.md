# Tasks

## 1. Schema and contracts

- [ ] 1.1 Add `'decline'` to `APPROVAL_ACTIONS` in `workflow/case.entity.ts`. Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/AllowDeclineApprovalAction` (design decision 6). Check that the migration only replaces `CHK_case_recommendations_approval_action`. Verify: `migration:revert` then `migration:run` succeeds on `whitebank_lending_76`.
- [ ] 1.2 Update the `POST :id/approval` OpenAPI docs in `cases.controller.ts` (the action description and the 422 text), then regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the diff only adds `decline` to the enums and changes the descriptions.

## 2. Implementation

- [ ] 2.1 In `CasesService.decide`, handle `decline` per design decisions 1–3: the two 422 mismatches, no authority check, stage `declined`, the activity `Declined by approver`, and no event. Verify: lint and typecheck pass.
- [ ] 2.2 Export `POLICY_REQUIREMENTS_NOT_MET` from `decisioning/index.ts`. In `ApplicationStatusService.get`, fall back to it when a declined case's decision has no borrower reason codes (design decision 4). Verify: lint passes, including module boundaries.
- [ ] 2.3 After `gen:api`, add `components/decline-dialog.tsx` and wire it into `approvals/page.tsx`: the `decline` action, `done=declined` → `Declined.`, the new 422 text, and the Decline button only on `decline` rows (design decision 7). Verify: staff lint, typecheck and build pass.

## 3. Approval scenarios (`apps/api/test/workflow-credit-approval.e2e-spec.ts`)

- [ ] 3.1 Add the e2e test `Approver declines a decline recommendation`. Verify: it passes.
- [ ] 3.2 Keep the e2e test `Approving a decline recommendation is refused`. Verify: it still passes.
- [ ] 3.3 Add the e2e test `Declining a counter-offer recommendation is refused`. Verify: it passes.
- [ ] 3.4 Add the e2e test `A second decline changes nothing`. Verify: it passes.
- [ ] 3.5 Add the e2e test `Another tenant's case returns 404 on decline`. Verify: it passes.
- [ ] 3.6 Add the e2e test `The recommending user cannot decline`. Verify: it passes, and `The recommending user cannot approve or return` still passes.

## 4. Borrower status scenario (`apps/api/test/self-service-application-status.e2e-spec.ts`)

- [ ] 4.1 Add the e2e test `A staff decline shows the generic reason and no rationale`. Verify: it passes, and `F6 decline shows a respectful message and reason` still passes.

## 5. Staff screen scenario (`apps/staff/e2e/workflow-credit-approval.spec.ts`)

- [ ] 5.1 Give `recommendedApplicant` in `e2e/applicants.ts` a `decline` option (reason code `HIGHER_RISK`, a rationale, no terms). Add the Playwright test `Approver declines a decline recommendation from the approvals screen`. Verify: it passes, and the other three approvals screen tests still pass.

## 6. Docs

- [ ] 6.1 When archiving, update the `workflow-credit-approval` spec's Purpose: the approver approves, returns, or confirms a decline. Verify: `openspec validate --all --strict` passes.
