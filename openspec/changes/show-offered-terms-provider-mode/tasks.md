# Tasks

## 1. Contracts

- [ ] 1.1 Add `offeredAmount` (nullable money) and `offeredTenorMonths` (nullable int) to the `Case` entity, with a `CHK_cases_offered_terms` both-or-neither check. Run `migration:run` first, then generate `AddCaseOfferedTerms`. Add the backfill `UPDATE … FROM offers` to `up` (design Decisions 2 and 3). Verify: `pnpm --filter @whitebank-lending/api migration:run` applies it, and `migration:generate` afterwards reports no changes.
- [ ] 1.2 Add `offeredAmount` (`string | null`, decimal string) and `offeredTenorMonths` (`number | null`) to `CaseDto`, and map them in `toDto` with `formatMoney` (design Decision 4). Verify: typecheck.
- [ ] 1.3 Export `configuredMode(category)` from `integration-hub`: `resolveMode(<CATEGORY>_MODE)`. Add an optional `providerMode` to the unavailable variant of `Checks` (design Decision 6). Verify: typecheck.
- [ ] 1.4 Regenerate `apps/api/openapi.json` with `openapi:emit`. Verify: the diff shows only the two `CaseDto` fields.

## 2. API behaviour

- [ ] 2.1 `CasesService.move()` sets the offered terms from `recommendedTerms` when the event is an approved `DecisionMade` that has them, in the same update as the stage change. Verify: 4.1 and 4.2.
- [ ] 2.2 `CasesService.decide()` sets the offered terms to the approved terms in the case update on `approve`. Verify: 4.3.
- [ ] 2.3 The decision pipeline stores `providerMode: configuredMode(category)` on unavailable checks, and `checkRows` returns `c.providerMode ?? null` for them. Update the `CaseCheckDto.providerMode` description. Verify: 4.4.

## 3. Staff app

- [ ] 3.1 Add one helper that formats the offered terms and the request (design Decision 5, table). Use it in the `apps` page Amount cell and in the `case` page header `Facts`. Verify: 4.5 to 4.9.

## 4. Tests

- [ ] 4.1 `apps/api/test/workflow-case-tracking.e2e-spec.ts`: add `An approval with terms sets the offered terms` and `A referral sets no offered terms`. Verify: the file passes.
- [ ] 4.2 Same file: update `Another tenant's event does not move the case` to publish recommended terms and to assert no offered terms on tenant A's case. Verify: the file passes.
- [ ] 4.3 `apps/api/test/workflow-credit-approval.e2e-spec.ts`: add `An approver's counter-offer becomes the offered terms`, using the existing helpers. Verify: the file passes.
- [ ] 4.4 `apps/api/test/workflow-case-view.e2e-spec.ts`: update `Unavailable checks show their reason` to expect provider mode `simulated`. Verify: the file passes.
- [ ] 4.5 `apps/staff/e2e/workflow-case-tracking.spec.ts`: add `All applications shows a counter-offer's terms and the request` and `All applications labels a request and omits it from a matching offer`. The counter-offer case comes from `recommendedApplicant`, approved through the API as `approver`. Verify: the file passes.
- [ ] 4.6 `apps/staff/e2e/workflow-case-view.spec.ts`: add `The case header shows a counter-offer's terms and the request`. Verify: the file passes.
- [ ] 4.7 Same file: add `A case before an offer shows its requested terms` and `An offer equal to the request shows no requested text`. Verify: the file passes.
- [ ] 4.8 Same file: add `An outage case badges its unavailable checks Simulated`, with a `SYN-OUTAGE` submission through `referredApplication`. Verify: the file passes.
- [ ] 4.9 Run the existing staff specs that assert amounts (`workflow-case-tracking`, `workflow-case-view`, `booking-pre-booking-checklist`) and fix any assertion the new wording breaks, without weakening it. Verify: they pass.

## 5. Docs and checks

- [ ] 5.1 Grep `docs/` for the case amount and for unavailable-check descriptions, and update any stale text. Verify: grep shows nothing stale.
- [ ] 5.2 Run `pnpm format:check`, `pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: all pass.
