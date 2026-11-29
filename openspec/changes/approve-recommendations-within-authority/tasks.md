# Tasks

## 1. Schema and contracts

- [ ] 1.1 Add `approvalLimit` (`numeric(18,2)`, nullable, `numericTransformer`) and `approvalGrades` (`text[]`, nullable) to `StaffUser`, with `CHK_staff_users_approval` (design decision 1). Add `approvalAction`, `decidedByUserId`, `decidedByName` and `decidedAt` (all nullable) to `CaseRecommendation`, with `CHK_case_recommendations_approval_action` and `CHK_case_recommendations_decided` (design decision 6). Run `migration:run` first, then `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/AddApprovalAuthority`. Check that it only adds these columns and checks. Verify: `migration:revert` then `migration:run` succeeds on `whitebank_lending_58`.
- [ ] 1.2 Add `CaseApproved { applicationId; approvedTerms: LoanTerms }` to `DomainEvents` in `common/events.ts`. Verify: typecheck passes.
- [ ] 1.3 Add `approvalAuthority: { limit: Decimal; grades: string[] } | null` to `StaffPrincipal` and set it in `AuthGuard` from the loaded user (design decision 1). Verify: typecheck passes, and the `platform-staff-identity` suite still passes.
- [ ] 1.4 In `workflow`, add `ApproveCaseDto` (`action` in `approve`/`return`), `CaseApprovalDto` (`action`, `stage`, `decidedBy`, `decidedAt`), `ApprovalAuthorityDto` (`limit` decimal string, `grades`), `ApprovalCaseDto` (`CaseDto` + `grade` + `recommendation`) and `ApprovalsDto` (`authority` nullable, `cases`). Verify: typecheck passes.

## 2. Implementation

- [ ] 2.1 In `cases.service.ts`, add `decide(staff, caseId, action)` following design decisions 2–8: one transaction with the case locked, 404 as null, 409, the recommender 403, the decline 422, the authority 403 with its fixed detail, then the recommendation update, the stage update, the activity insert, and `CaseApproved` after commit for `approve` only. Verify: lint, including module boundaries, passes.
- [ ] 2.2 In `cases.controller.ts`, add `POST :id/approval` with `@Roles('approver')`, `ParseUUIDPipe`, 201 with `CaseApprovalDto`, and documented 400, 403, 404, 409 and 422 responses. Verify: lint and typecheck pass.
- [ ] 2.3 Add `CasesService.awaitingApproval(tenantId)` and a new `ApprovalsController` (`GET /v1/approvals`, `@Roles('approver')`) returning `ApprovalsDto` with the principal's authority (design decision 9). Register it in `workflow.module.ts`. Verify: lint and typecheck pass.
- [ ] 2.4 In `self-service/offers.service.ts`, subscribe to `CaseApproved` and build the offer through the same insert-and-quote path as `DecisionMade`, taking terms from `approvedTerms` and tracking the run in `running` (design decision 8). Verify: lint and typecheck pass.
- [ ] 2.5 Regenerate `apps/api/openapi.json` with `pnpm --filter @whitebank-lending/api openapi:emit`. Verify: the diff adds only the two routes and their DTOs.
- [ ] 2.6 In `db/seed.ts`, set the `approver` persona's authority to 1000000.00 and `{A,B,C}` on every run (design decision 11). Verify: `db:seed` runs twice on `whitebank_lending_58`, and Rina holds the authority.
- [ ] 2.7 After `pnpm --filter @whitebank-lending/staff gen:api`, add `app/(shell)/approvals/page.tsx` and `loading.tsx` with the header, the table, the per-row server action, the status message and the error codes of design decision 10. Verify: staff lint, typecheck and build pass.

## 3. Approval scenarios (`apps/api/test/workflow-credit-approval.e2e-spec.ts`)

Set up like `workflow-recommendation.e2e-spec.ts`: random tenants A and B with the `PL` product (seed limits and rates) and rule set v1, an officer `Synthetic Officer One`, and approvers inserted with the display name and authority each Scenario names, each with a session. Each test submits a fresh `SYN-F2-THIN` (aged 27, 200000.00 / 36, declared 56000.00) through `IntakeService`, waits for `review`, and recommends through the API. `CaseApproved` is collected with `bus.on`. `afterAll` deletes the test tenants' rows.

- [ ] 3.1 Add the e2e test `Approver approves a counter-offer within authority`. Verify: it passes.
- [ ] 3.2 Add the e2e test `An amount above the approver's limit is refused`. Verify: it passes.
- [ ] 3.3 Add the e2e test `A grade outside the approver's grades is refused`. Verify: it passes.
- [ ] 3.4 Add the e2e test `An approver without authority is refused`. Verify: it passes.
- [ ] 3.5 Add the e2e test `The recommending user cannot approve or return`. Verify: it passes.
- [ ] 3.6 Add the e2e test `Approver returns a case and the officer recommends again`. Verify: it passes.
- [ ] 3.7 Add the e2e test `Approving a decline recommendation is refused`. Verify: it passes.
- [ ] 3.8 Add the e2e test `The approval and the return appear in the case history`. Verify: it passes.
- [ ] 3.9 Add the e2e test `An officer gets 403 on approve`. Verify: it passes.
- [ ] 3.10 Add the e2e test `A second approval changes nothing`. Verify: it passes.
- [ ] 3.11 Add the e2e test `Another tenant's case returns 404 on approve`. Verify: it passes.
- [ ] 3.12 Add the e2e test `Concurrent approvals move the case once`. Verify: it passes five runs in a row.
- [ ] 3.13 Add the e2e test `The approvals list shows the waiting cases and the authority`. Verify: it passes.
- [ ] 3.14 Add the e2e test `An officer cannot list approvals`. Verify: it passes.
- [ ] 3.15 Add the e2e test `The seeded approver holds ₱1,000,000 for grades A–C` (seeded data). Verify: it passes.
- [ ] 3.16 Add the e2e test `F2 counter-offer is approved, accepted, signed and disbursed`: the statement request and upload with the `statement-world` fixtures, then the channel offer, acceptance and signature routes, and the booking and checker routes with `ops` and `opssup` users, as in `documents-statement-upload` and `booking-core-booking`. Verify: it passes.

## 4. Offer scenarios (`apps/api/test/self-service-offer-acceptance.e2e-spec.ts`)

- [ ] 4.1 Add the e2e test `An approver's counter-offer gets an offer at the approved terms`: submit `SYN-F2-THIN`, wait for `review`, publish `CaseApproved` on the bus, then read the offer through the channel route. Verify: it passes.
- [ ] 4.2 Extend `A second approval does not replace the offer` to publish `CaseApproved` after the second `DecisionMade`. Verify: it passes, and the suite's other tests still pass.

## 5. Staff scenarios (`apps/staff/e2e/workflow-credit-approval.spec.ts`)

- [ ] 5.1 Add `recommendedApplicant(request, persona)` to `apps/staff/e2e/applicants.ts`: it submits `SYN-F2-THIN` (or `SYN-OUTAGE`), waits for `review`, and recommends as seeded `officer` through the API (`counter` 120000.00 / 36 with `VERIFIED_INCOME`, or `approve` at the requested terms with `POLICY_EXCEPTION`). It returns the applicant's name (design decision 12). Verify: lint passes.
- [ ] 5.2 Add the Playwright test `Approver approves a counter-offer from the approvals screen`. Verify: it passes twice in a row.
- [ ] 5.3 Add the Playwright test `An approval above authority shows an alert and keeps the case waiting`. Verify: it passes twice in a row.
- [ ] 5.4 Add the Playwright test `Approver returns a case from the approvals screen`. Verify: it passes twice in a row.
- [ ] 5.5 Add the Playwright test `Compliance sees the approvals list without buttons`. Verify: it passes, and `platform-staff-shell.spec.ts` still passes (Rina still lands on `/approvals`).

## 6. Integration check

- [ ] 6.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
