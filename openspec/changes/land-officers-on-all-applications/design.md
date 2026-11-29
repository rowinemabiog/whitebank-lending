## Context

The staff app maps each role to a landing route in one place (`LANDING` in `apps/staff/lib/nav.ts`, read through `landingFor`). Sign-in, the root page, the redirect for routes outside a role's navigation, and the "Not found" link all use it. `branch` and `officer` map to `queues`, which falls through to the "Not in this release" catch-all. In this release the built screens are All applications, New assisted application, the case view, Approvals, Booking and AML escalations.

## Goals / Non-Goals

**Goals:**

- Branch and loan officers land on a built screen: All applications.

**Non-Goals:**

- Building Work queues (`LND-WF-002`).
- Moving any other role's landing page.

## Decisions

- **Change the `branch` and `officer` entries of `LANDING` to `apps`.** Every landing path goes through `landingFor`, so this one change covers sign-in, root, out-of-navigation redirect and the "Not found" link. The navigation order stays as is (My work first): only the landing changes.
- **Compliance stays on Audit log.** The issue's acceptance says every other role is unchanged, and compliance is not in the F1/F2 demo path. Collections, risk and admin have no built screen in their navigation, so no rule like "land on a built screen" could apply to every role anyway.
- **PRD §4.1 stays as is.** The PRD is product intent and Work queues is still the intended long-term landing for both roles. The spec records current behavior. This is a release-scoped deviation: the change that builds Work queues (`LND-WF-002`) should revisit these two landing pages.

## Rejected

- **Also move compliance to AML escalations:** it contradicts the issue's acceptance and is outside the demo path.
- **Update the PRD §4.1 "Lands on" column:** it would turn a temporary, release-scoped choice into product intent.

## Risks / Trade-offs

- [When Work queues is built, officers will still land on All applications] → Recorded above so `LND-WF-002`'s proposal picks it up.
