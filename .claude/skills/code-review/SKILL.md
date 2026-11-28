---
name: code-review
description: Review the branch diff for conventions, architecture, security and project rules in WhiteBank Lending. Use after spec review and manual testing are clean, in a fresh session or subagent.
---

# Code review

Diff: `git fetch origin main && git diff origin/main...HEAD` (local `main` may be stale, especially in a worktree). Cite the rule behind every finding.

First read every file in `docs/adr/` and the Non-negotiables in `AGENTS.md`; those are the rules. Do not rely on memory of them.

- Conventions: `pnpm lint` and `pnpm format:check` clean; names follow the Nest module naming in ADR-0001.
- Placement: code sits where the AGENTS.md "Where to edit" table says.
- Decisions: nothing breaks an accepted rule in `docs/adr/` (cite `ADR-NNNN Rn`). Pay special attention to: module boundaries, `tenant_id` on every table and query, money types, nothing stored that core owns.
- Security: input validated by DTOs, access checked, tenant isolation tested, no secrets or personal data in logs or fixtures (synthetic data only).
- Errors: only RFC 9457 problem details via `ProblemDetailsFilter` (ADR-0004 R2).
- Migrations: new files only; no edits to merged migrations.
- Tests: real assertions, nothing skipped or weakened, one e2e per Scenario.
- Dependencies: every new one is named and justified in the proposal.

Output: findings ranked most severe first, each with file:line, the rule, and a suggested fix. Or "Clean."
