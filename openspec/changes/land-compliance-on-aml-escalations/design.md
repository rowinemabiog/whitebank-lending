## Context

The staff app maps each role to a landing route in one place (`LANDING` in `apps/staff/lib/nav.ts`, read through `landingFor`). Sign-in, the root page, the redirect for routes outside a role's navigation, and the "Not found" link all use it. `compliance` maps to `audit`, which falls through to the "Not in this release" catch-all. `aml` (AML escalations) is built and is in compliance's navigation.

## Goals / Non-Goals

**Goals:**

- Compliance lands on a built screen: AML escalations.

**Non-Goals:**

- Building Audit log.
- Moving any other role's landing page.

## Decisions

- **Change the `compliance` entry of `LANDING` to `aml`.** Every landing path goes through `landingFor`, so this one change covers sign-in, root, out-of-navigation redirect and the "Not found" link. Navigation order stays as is: only the landing changes.
- **PRD §4.1 stays as is.** The PRD is product intent and Audit log is still the intended long-term landing for compliance. The spec records current behavior. This is a release-scoped deviation: the change that builds Audit log should revisit compliance's landing page (same approach as #75 for officers).
- **The landing test checks the URL only.** The issue's acceptance mentions the read-only notice; it is shown on every signed-in compliance page and already has its own Scenario ("Compliance sees the read-only notice"). The manual test captures it on AML escalations.
- **The "Routes outside the role's navigation" Scenarios stay as is.** They use the `branch` persona, whose landing does not change.

## Rejected

- **Update the PRD §4.1 "Lands on" column:** it would turn a temporary, release-scoped choice into product intent.
- **Assert "Read-only access" inside "Each role lands on its landing page":** duplicates the existing read-only notice Scenario and mixes two requirements in one test.
- **Also move collections, risk and admin:** none has a built screen in its navigation; the issue leaves them.

## Risks / Trade-offs

- [When Audit log is built, compliance will still land on AML escalations] → Recorded above so that change's proposal picks it up.
