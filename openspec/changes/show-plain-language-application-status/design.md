# Design

## Context

- Workflow (#15) keeps one case per application. `CasesService` moves its stage on the domain events (`cases.service.ts`). `workflow/index.ts` exports no read by application id.
- Decisioning (#18) stores one immutable decision record per application with `borrowerReasonCodes` (`evaluate.ts:291`). It exports `DecisionsService.findByApplication(tenantId, applicationId)`.
- Score reason codes have borrower text in `REASONS` (`ai-scoring/cold-start-scorecard.ts:21`), which `ai-scoring/index.ts` does not export. `POLICY_REQUIREMENTS_NOT_MET` (`evaluate.ts:97`) has no borrower text.
- Channel routes use `@Channel()` and `@CurrentChannel()` (ADR-0007). Ownership follows `GET /v1/applications/{id}` (`intake.controller.ts:305`): `IntakeService.get(tenantId, id)`, then compare `customerRef`, and return 404 on any miss.

The requirements are in `specs/self-service-application-status/spec.md`.

## Goals / Non-Goals

**Goals:** a borrower can see where their application stands and what to do next. A declined borrower gets a respectful message and borrower-safe reasons, and never sees internal scoring or screening.

**Non-Goals:** notifications, webhooks, information requests, per-tenant or per-language copy, a staff view.

## Decisions

These are the grill answers (#24), each with its reason.

1. **The stage comes from workflow.** Workflow exports `CasesService` from `WorkflowModule` and `index.ts`, with a new `stageOf(tenantId, applicationId): Promise<CaseStage | null>`. Self-service imports `WorkflowModule`. Why: workflow already owns the stage machine, and reading it keeps one source of truth.
2. **An application with no case yet reads as `submitted`.** Workflow creates the case asynchronously after `ApplicationSubmitted`, so for a short time an owned application has no case. Why: the borrower did submit, and a 404 or 503 there would be wrong.
3. **Borrower stages are their own codes.** The mapping from case stages lives in the self-service module as one constant `Record<CaseStage, { stage, message, nextAction }>`, with the stages and copy from the spec. `review` reads like `submitted`, so a borrower never learns the case was referred. Why: internal stages (`review`, `pending_checker`) are staff vocabulary.
4. **Response shape.** `ApplicationStatusDto` is `{ applicationId, stage, message, nextAction: { code, label } | null, reasons: { code, text }[] }`. It has explicit `@nestjs/swagger` decorators (ADR-0004 R3), and `stage` and `nextAction.code` are enums. There are no timestamps, score, grade or decision id. Why: this is what a tracker needs. An `updatedAt` can come when a screen asks for it.
5. **Reason text is owned by decisioning.** `ai-scoring/index.ts` exports `REASONS`. Decisioning exports `borrowerReasons(codes: string[]): { code: string; text: string }[]`. The helper maps `POLICY_REQUIREMENTS_NOT_MET` to `Your application does not meet our current lending requirements.` and every score code to its `REASONS` text. An unknown code gets the policy text, so no internal code ever shows without borrower text. Self-service calls `DecisionsService.findByApplication` only when the stage is `declined`, and passes on only `borrowerReasonCodes`. Why: decisioning produces the codes (`LND-DEC-007`), and ai-scoring owns their wording (`LND-AIS-003`).
6. **English constants** in code. Why: per-tenant and per-language templates are `LND-NTF-001`, which is out of scope.
7. **Route:** `GET applications/:id/status` on a new `ApplicationStatusController` in `self-service` under `@Channel()`, with `ParseUUIDPipe({ errorHttpStatusCode: 404 })`. A non-UUID, unknown, other-tenant or other-borrower id gets a 404 problem, as `GET /v1/applications/{id}` does; the non-UUID detail comes from `ParseUUIDPipe`.
8. **Two Scenarios beyond the grill's five.** `Status holds no score, grade or sanctions wording` gives `LND-AIS-003` its own requirement and checks the raw body, as the issue's acceptance says "nowhere in the payload". `An accepted offer moves the status through to disbursed` covers the later stages, so every row of the mapping is tested.

## Rejected

- **Self-service keeps its own status table, fed by the events.** It would copy workflow's state machine and could drift from it.
- **404 or 503 until the case exists.** The borrower did submit, so saying so is correct.
- **Showing `review` as its own borrower stage ("Referred").** It leaks an internal decision path and does nothing for the borrower, since information requests are out of scope.
- **Borrower text kept in self-service.** It would split reason wording from the codes decisioning emits and ai-scoring defines.
- **`updatedAt` in the response.** Nothing needs it yet.

## Risks / Trade-offs

- [The stage is `offer` but core was down when the offer was quoted] → the status says the offer is ready, and `GET …/offer` returns 503 until core answers. This is acceptable: the offer exists, and the app retries.
- [A stage added to `CASE_STAGES` later] → the `Record<CaseStage, …>` mapping fails typecheck until it maps the new stage.
