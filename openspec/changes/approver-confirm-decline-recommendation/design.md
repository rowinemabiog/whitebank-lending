# Design

## Context

- `CasesService.decide(staff, caseId, action)` (`workflow/cases.service.ts`) handles `approve` and `return` in one transaction:
  - It locks the case (`pessimistic_write`), checks stage `approval` (409), reads the latest recommendation, and refuses its maker (403).
  - It then writes `approvalAction`, decider and time onto the recommendation, moves the stage, and inserts one activity.
  - `approve` on a `decline` recommendation is a 422 (`A decline recommendation can only be returned`).
- `APPROVAL_ACTIONS = ['approve', 'return']` (`case.entity.ts:128`) drives the DTO `@IsIn`, the OpenAPI enum, and the DB check `CHK_case_recommendations_approval_action`.
- `declined` is already a case stage. It is closed (`CLOSED_STAGES`), the staff stage pill shows it, and today only `DecisionMade` `declined` reaches it.
- Borrower status (`self-service/application-status.service.ts:95`) lists `decision.borrowerReasonCodes` for a declined case. `evaluate.ts:298` leaves those codes empty for referred decisions, so a staff decline would show no reason. `borrowerReasons()` maps `POLICY_REQUIREMENTS_NOT_MET` to `Your application does not meet our current lending requirements.`
- The staff `approvals` page posts `{ action }` from an inline server action and maps the response to a fixed error code or `done` text. `components/request-documents-dialog.tsx` shows the confirm-dialog pattern: a native `<dialog>` opened with `showModal()`.
- In the prototype, the decline modal (`prototype.html:1314`) has the title `Decline this application?`, the text `The borrower sees a plain-language decline with reason codes and no internal scores.`, and a danger `Decline` button. Its history line is `Declined by approver: <reason>`.

## Goals / Non-Goals

**Goals:** a `decline` approval action under the existing guards; the borrower seeing `declined` with a borrower-safe reason; a Decline button with a confirm dialog on the approvals screen.

**Non-Goals:** decline authority limits, credit committee, notifications or adverse-action letters, a decline event, a borrower reason picked at decline time, declining from `review`, buttons on the case screen.

## Decisions

1. **`decline` is a third action on the existing route.**
   - `APPROVAL_ACTIONS` becomes `['approve', 'return', 'decline']`, so the DTO, the OpenAPI enum and the entity check follow.
   - In `decide`, after the existing stage and maker checks, a mismatch between the action and the recommendation is a 422:
     - `approve` on `decline`: `A decline recommendation can only be declined or returned`.
     - `decline` on `approve` or `counter`: `Only a decline recommendation can be declined`.
   - The target stage is `offer`, `review` or `declined`. The activity action is `Declined by approver`.
   - Why: it reuses the lock, the 404/409/403 guards and the recommendation trail as they are. A second decline sees stage `declined` and gets 409, which also settles double-clicks and replays.
2. **No authority check for `decline`.** Any approver may decline. Why: the issue's out-of-scope list and the grill. Declining adds no credit exposure.
3. **No event, and the decision record is untouched.** Why: nothing listens for a staff decline yet (notifications are out of scope). The decision record is the pipeline's immutable output, and the staff decline is a case outcome recorded on the recommendation and in the history.
4. **Borrower reason fallback in self-service.** For a declined case, `reasons = borrowerReasons(codes.length ? codes : [POLICY_REQUIREMENTS_NOT_MET])`. `decisioning/index.ts` exports `POLICY_REQUIREMENTS_NOT_MET`. Why: grill (generic fallback). It shows no score, rule or staff rationale. It needs no schema change and leaves the auto-decline paths alone, because they always carry codes.
5. **History text `Declined by approver`.** Why: grill. It follows the prototype's wording without the reason, because the officer's override reason code is internal.
6. **Migration.** `AllowDeclineApprovalAction` is written by hand: it drops and re-adds `CHK_case_recommendations_approval_action` with `'decline'`, and its `down` restores the old check. `migration:generate` reports no changes, because TypeORM does not compare check expressions. Why: a merged migration is never edited.
7. **Staff screen.**
   - A new client component, `components/decline-dialog.tsx` (`DeclineDialog({ caseId })`), sits inside the row's existing form in place of Approve when the recommendation is `decline`.
   - It renders a `Decline` button that opens a native `<dialog>` (`aria-labelledby`) titled `Decline this application?`, with the prototype's text. Inside are Cancel (`dialog.close()`) and a red submit `Decline` button with `name="action" value="decline"`, which submits the row's form.
   - The server action accepts `decline`, redirects to `?done=declined` and shows `Declined.`.
   - The 422 error text becomes `This action does not match the recommendation.`
   - Why: grill (confirm dialog). The design follows `RequestDocumentsDialog`. Submitting the enclosing form avoids nested forms and keeps a single `decide`.
8. **Tests.**
   - The API e2e tests go in `workflow-credit-approval.e2e-spec.ts`, which already has the `inApproval(t, rec)` and `decide` helpers. `decide` gains an action parameter where needed.
   - The status Scenario goes in `self-service-application-status.e2e-spec.ts`. It follows the "A case waiting for an approver" setup and adds an approver.
   - Playwright adds a `decline` option to `recommendedApplicant`.

## Rejected

- **The approver picks a borrower reason in the dialog** (the prototype's select). It needs a new column, a code list and a form field. It is too much for the 2026-12-01 deadline. It can be added later, without changing the route, as an optional field.
- **The officer picks a borrower reason when recommending.** It would also change `workflow-recommendation`, and the reason would come from the maker rather than the checker.
- **Mapping the officer's override reason code to borrower text.** Those codes (`HIGHER_RISK` …) are internal risk language, and LND-AIS-003 keeps them away from the borrower.
- **Writing a new decision record or publishing `DecisionMade` `declined`.** The decision record is immutable pipeline output, and `DecisionMade` would re-run its consumers (offers, notifications) for a staff action.
- **A separate `POST /v1/cases/{id}/decline` route.** It would duplicate the guards. The approval route already models the approver's decision.
- **Submitting without a confirm dialog** (like Approve and Return). The grill chose a confirm because a decline is final for the borrower.

## Risks / Trade-offs

- [The generic reason is vague for the borrower] → It is borrower-safe and standardised (`LND-DEC-007`). A picked reason is a later, additive change.
- [Passing a server action to a client component] → This is supported by Next.js, and the staff build verifies it.
