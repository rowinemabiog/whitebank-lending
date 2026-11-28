# Proposal

## Why

Nothing decides a submitted application yet. Intake publishes `ApplicationSubmitted`, and workflow is ready to move cases on `DecisionMade`, but no module runs the checks, policy rules and score in between. F1 (steps 02–03) needs an automatic approval at score 742 (A). F6 (steps 01–02) needs a sanctions knockout that declines without scoring and escalates. This change, issue #18, creates the `decisioning` module. It delivers the knockout, referral-trigger and derived-variable parts of `LND-DEC-002`, plus `LND-DEC-005` (bands and the auto-approval limit), the issue's subset of `LND-DEC-006`, `LND-DEC-007` (borrower-safe decline reasons), the sanctions-escalation hand-off of `LND-CMP-005`, `LND-NFR-011` (a reproducible, immutable decision record) and the outage part of `LND-NFR-005`.

## What Changes

- **New `decisioning` module** (ADR-0001). On `ApplicationSubmitted` it requests, in parallel through integration-hub, the credit report, KYC, AML screening, fraud assessment and income verification for the applicant reference. It then evaluates the tenant's rule set for the application's product, scores through `ai-scoring` when that is allowed, maps the result to an outcome, stores one immutable decision record, and publishes `DecisionMade`. On an AML match it also publishes `ScreeningMatchFound`.
- **Rule set v1 for `PL`**, adapted from the prototype's rule set v4, stored as versioned tenant configuration (ADR-0002 R2) and seeded for the demo tenant:
  - knockouts: age 21–65, no sanctions match, no existing default (a worst delinquency of 90 days or more);
  - referral triggers: debt-to-income above 40%, declared and verified income differing by more than 15%, income not verified, thin file or no bureau hit, a fraud or identity flag, an amount above the product's auto-approval limit, a provider unavailable, product automation not `live`, and no rule set;
  - bands: approve at 700 or above, refer from 600 to 699, decline below 600.
- **Outcome order:** a failed knockout declines without scoring; otherwise any referral trigger refers; otherwise the band decides.
- **Decision record:** the facts each rule used and the normalised provider results, each rule's result, the rule set and model versions, the provider mode of each check, the score, grade, probability of default and reasons, the outcome, and borrower-safe reason codes. It carries no display name and no birth date. The database refuses updates and deletes.
- **`DecisionsService.findByApplication(tenantId, applicationId)`**, exported for #19 (case view) and #24 (borrower status). No HTTP endpoint.
- **`ScreeningMatchFound` payload gains `matches`** (each with `listName` and `summary`), so compliance (#25) can open an escalation without a lookup. Nothing publishes this event yet, so no subscriber is affected (ADR-0005 R5).
- **Simulated persona change:** `SYN-F1-PRIME`'s verified income now has 72 months of history instead of 24. The pipeline takes employment months from income verification, and 72 is what gives F1 its 742 (A), matching the scorecard spec's F1 facts.

## Capabilities

### New Capabilities

- `decisioning-decision-pipeline`: the automated decision on submission (checks, knockouts, referral triggers, score bands), the immutable decision record and its in-process read, `DecisionMade` and `ScreeningMatchFound`, and outage handling.

### Modified Capabilities

- `integration-hub-income-verification`: the prime persona's months of income history change from 24 to 72 in "Prime persona returns verified income equal to declared, labelled simulated".

## Impact

- **Nest modules:** new `decisioning` (`apps/api/src/decisioning/`), imported by `app.module.ts`. It imports `integration-hub` (the five clients and `ProviderUnavailable`), `ai-scoring` (`ScoringService`) and `products` (`ProductsService.getVersion` for the auto-approval limit, automation and rates), each through its `index.ts`. `integration-hub` changes one persona value.
- **Shared code:** `common/events.ts` adds `matches` to `ScreeningMatchFound`.
- **Database:** new tables `rule_sets` and `decision_records` (both with `tenant_id`), plus a trigger that rejects UPDATE and DELETE on `decision_records`, in one migration. The demo seed adds `PL` rule set v1.
- **API contract:** unchanged (no new route).
- **Staff app:** no code change. The All applications screen shows the new stages because workflow already reacts to `DecisionMade`.
- **Dependencies:** none.

## Out of scope

- Rules editor, rule set versioning under maker-checker, effective dates (`LND-DEC-001`, `LND-DEC-003`) and the test harness (`LND-DEC-004`).
- Warning and pricing-adjustment rule types (the rest of `LND-DEC-002`), and the related-party, policy-exception and low-confidence triggers (the rest of `LND-DEC-006`).
- External decision engine (`LND-DEC-008`), human review, the kill switch.
- Retention of the decision record's personal data (`LND-CMP-004` is not specified yet).
- A staff or channel endpoint for the decision (#19 and #24 add them).
- Retrying a referral caused by an outage, and an outbox (ADR-0005 Consequences).
