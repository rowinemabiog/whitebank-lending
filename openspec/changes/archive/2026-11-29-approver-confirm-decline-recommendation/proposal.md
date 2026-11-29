# Proposal

## Why

A referred case can end in a staff decline. Today an officer can recommend `decline`, but the approver can only return it, so the case goes back to `review` and stays there. No staff path reaches `declined`; only the decision pipeline's auto-decline does. This change, issue #76, lets a second user (the approver) confirm the officer's decline under maker-checker (`LND-WF-005`, PRD §5 "Approver: approve, decline or counter-offer", PRD §7.2 reviewer actions). The borrower then sees the decline with a borrower-safe reason (`LND-DEC-007`).

## What Changes

- **`POST /v1/cases/{id}/approval`** accepts a third action, `decline`. It is valid only when the latest recommendation is `decline`. Otherwise the answer is 422 and nothing changes. `approve` on a decline recommendation stays a 422. `decline` keeps the guards that `approve` and `return` already have: role `approver`, stage `approval` (otherwise 409), the case row locked, and a 403 for the user who made the recommendation. A decline needs no approval authority: any approver may decline.
- On success the case moves `approval` → `declined`. The recommendation records `approvalAction: decline`, the decider and the time. One history entry is added: actor the approver, action `Declined by approver`, stage before `approval` and stage after `declined`. Nothing is published, and the decision record stays unchanged.
- **Borrower status (`self-service`).** A declined application whose decision record has no borrower reason codes shows the generic `POLICY_REQUIREMENTS_NOT_MET` reason. That applies to a referred case declined by staff. It shows no score and no staff rationale.
- **Staff `approvals` screen.** A row with a `decline` recommendation gets a Decline button next to Return. It opens a confirm dialog, `Decline this application?`. Confirming shows `Declined.` and drops the row. Cancel changes nothing.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-credit-approval`: the `decline` action replaces "A decline recommendation cannot be approved". The maker-checker rule covers `decline`, and the approvals screen gets a Decline button with a confirm dialog.
- `self-service-application-status`: a decline with no decision reason codes shows `POLICY_REQUIREMENTS_NOT_MET`.

## Impact

- **Nest modules:**
  - `workflow`: `APPROVAL_ACTIONS` gains `decline`. `CasesService.decide` handles it. The 422 messages change, and the route's OpenAPI docs are updated.
  - `self-service`: `ApplicationStatusService` falls back to `POLICY_REQUIREMENTS_NOT_MET`, which `decisioning` exports.
  - `decisioning`, `platform`, `common`: no behavior change. `decisioning` only exports an existing constant.
- **Database:** one migration replaces `CHK_case_recommendations_approval_action` so that it also allows `decline`.
- **API contract:** the `action` enum on `ApproveCaseDto` and `CaseApprovalDto` gains `decline`.
- **Staff app:** `approvals/page.tsx` (the action, its messages, the button), plus a new client component `components/decline-dialog.tsx`.
- **Dependencies:** none.

## Out of scope

- Authority limits for declines. Credit committee voting.
- Adverse-action letters or notifications to the borrower. Publishing a decline event.
- Choosing a borrower-specific reason at decline time. The prototype's reason select is deferred, and the generic reason is used instead.
- A decline straight from `review` without a recommendation. Decline buttons on the case screen.
