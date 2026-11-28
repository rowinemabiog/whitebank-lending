---
name: spec-review
description: Review an implemented OpenSpec change against its proposal, tasks and spec deltas. Use after /openspec-apply-change and before code review.
---

# Spec review

Input: a change id under `openspec/changes/<id>/`.
Cite file:line on every finding. Do not edit code.

1. Every task in tasks.md is checked and really done in the diff.
2. Every Requirement and Scenario in the spec deltas is implemented, and every Requirement title carries a valid PRD ID (`LND-*`) that exists in `docs/prd/whitebank-lending-prd.md`.
3. Every Scenario has an e2e test named exactly after it (grep `apps/api/test/` for the Scenario title) that would fail without the change.
4. The diff does nothing the specs do not describe.
5. Docs describing the changed behavior are updated, and `apps/api/openapi.json` is regenerated if the API changed.
6. `pnpm exec openspec validate <id> --strict` passes.

Output: findings marked blocking or non-blocking, or "Clean."
