# WhiteBank Lending - Agent Guide

Loan origination, decisioning and collections platform. Bank staff use `apps/staff`; borrowers use the WhiteBank mobile and web apps (not in this repo), which call `apps/api`.

## Source of truth

Precedence: **specs** (`openspec/specs/**`, current behavior) > **ADRs** (`docs/adr/`, binding rules) > **PRD** (`docs/prd/whitebank-lending-prd.md`, product intent; grep the section you need, do not read it whole) > **prototype** (`docs/prototype/whitebank-lending-prototype.html`, the team's clickable staff-app prototype: screens, navigation, roles, copy, design tokens).
The prototype is one 290KB HTML file; never read it whole. `const NAV` maps each route to its label and roles; each screen is `SCREENS.<route>` or `SCREENS['<route>']`; design tokens are the `:root` CSS variables. Open it in a browser to click through. Its data is fictional.
Read the relevant spec before changing behavior. Non-trivial changes need `openspec/changes/<id>/` (proposal, tasks, spec deltas) before any code is written.

## Where to edit

| Change                           | Location                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| API feature (PRD module)         | `apps/api/src/<module>/` — one Nest module per PRD module, kebab case (ADR-0001)                                     |
| Shared code (money, events)      | `apps/api/src/common/` — plain helpers any module may import; the only Nest module here is the global `EventsModule` |
| Provider adapter (new category)  | `apps/api/src/integration-hub/<category>/`, following `docs/integration-hub.md`                                      |
| Entity                           | `apps/api/src/<module>/*.entity.ts` (always has `tenant_id`, ADR-0002)                                               |
| Migration                        | `apps/api/src/db/migrations/` via `pnpm --filter @whitebank-lending/api migration:generate src/db/migrations/<Name>` |
| App wiring, global pipes/filters | `apps/api/src/app.module.ts`, `apps/api/src/configure-app.ts`                                                        |
| Error format                     | `apps/api/src/problem-details.filter.ts` only (ADR-0004 R2)                                                          |
| API e2e tests                    | `apps/api/test/*.e2e-spec.ts`                                                                                        |
| Staff e2e tests (Playwright)     | `apps/staff/e2e/*.spec.ts` — one test per shell or screen Scenario                                                   |
| API contract                     | `apps/api/openapi.json` — regenerate with `pnpm --filter @whitebank-lending/api openapi:emit`, never hand-edit       |
| Staff UI page                    | `apps/staff/app/(shell)/<route>/page.tsx` + `loading.tsx` (route keys and roles from `lib/nav.ts`)                   |
| Staff UI components              | `apps/staff/components/` (shadcn in `components/ui/`)                                                                |
| API types for staff              | generated into `apps/staff/lib/api-types.ts` by `gen:api` (gitignored)                                               |
| Specs                            | `openspec/specs/<module>-<capability>/spec.md` — flat, never nested                                                  |
| Decisions                        | `docs/adr/NNNN-<slug>.md`                                                                                            |

## Module names (ADR-0001)

`<module>` in the table above is the Nest module for the requirement's PRD prefix. NFR is cross-cutting and has no module.

| PRD prefix | PRD module                          | Nest module       |
| ---------- | ----------------------------------- | ----------------- |
| PC         | 6.1 Loan product configurator       | `products`        |
| INT        | 6.2 Application intake              | `intake`          |
| WF         | 6.3 Workflow and case management    | `workflow`        |
| DOC        | 6.4 Documents and e-signature       | `documents`       |
| COL        | 6.5 Collateral management           | `collateral`      |
| BKG        | 6.6 Booking and disbursement        | `booking`         |
| SS         | 6.7 Borrower self-service           | `self-service`    |
| CLX        | 6.8 Collections and recovery        | `collections`     |
| RPT        | 6.9 Analytics and reporting         | `reporting`       |
| NTF        | 6.10 Notifications                  | `notifications`   |
| PLT        | 6.11 Platform and administration    | `platform`        |
| DEC        | 7.2 Rules engine                    | `decisioning`     |
| AIS        | 7.3 AI credit scoring               | `ai-scoring`      |
| IH         | 9.1 Integration hub                 | `integration-hub` |
| CMP        | Compliance, security and governance | `compliance`      |

## Commands

- `docker compose up -d` — Postgres 17 for dev and tests
- `pnpm --filter @whitebank-lending/api migration:run` — apply migrations to the dev database (tests run them automatically)
- `pnpm --filter @whitebank-lending/api db:seed` — load synthetic demo data (refused in production; tests run it automatically). New demo data goes here, never in a migration (#37 moves the older persona and tenant seeds)
- `pnpm dev` — api on :3001 (Swagger at /docs), staff on :3000. In an issue worktree, use the ports in `.env.wt` instead (see Parallel development).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check`
- `pnpm exec openspec validate --all --strict`

## Working process

1. Read the spec, the ADRs it touches, and the module's code.
2. Propose (`/openspec-propose`). Verify with the `proposal-verifier` agent; do not apply until it says APPROVE.
3. Implement strictly per `tasks.md`. No drive-by refactors.
4. Every Scenario gets an e2e test named exactly after the Scenario. Docs change in the same PR.
5. `/spec-review`, manual test, `/code-review` (fresh session or subagent) until each is clean.
6. Archive (`/openspec-archive-change`), check what changed in `openspec/specs/`, then open the PR (show the draft first, except under `/ship-issue`, where the grill is the approval).

## Parallel development

Several issues run at once, one session each, through `/ship-issue <n>` (`.claude/skills/ship-issue/`).

- From the main checkout, `/ship-issue <n>` creates a worktree in `../whitebank-lending.worktrees/<n>-<slug>` with its own database `whitebank_lending_<n>` and ports (staff `3000+10n`, api `3001+10n`, listed in `.env.wt`). Open a new session there and run `/ship-issue <n>` again.
- The issue's state label (`ready` → `proposing` → `needs-approval` → `approved` → `implementing` → `in-review`, or `blocked-human`) says where it stands. `/ship-issue` with no number lists them.
- Start an issue only when every issue it is blocked by (GitHub blocked-by links) is closed. Two open issues never change the same spec capability.
- Keep at most 3 to 5 issues in flight. Merge PRs one at a time; each is rebased on `origin/main` first.
- Run `docker compose` only from the main checkout. Remove a finished worktree with `.claude/skills/ship-issue/wt.sh rm <n>`.

## Non-negotiables

- Follow every rule in `docs/adr/`. A deliberate violation goes in the PR's "ADR violations" section, never silently.
- **Synthetic data only.** No real customer names, government IDs, account numbers or bureau data in code, seeds, fixtures, tests or prompts (PRD 9.5).
- Live provider mode is never enabled outside production; simulated and sandbox output is labelled as such (`LND-IH-008`).
- Never edit a migration after it is merged; add a new one.
- No new dependency unless the proposal names it and says why.
- No secrets in the repo; only `.env.example` files. Never log secrets, tokens or personal data.
- Money is never a JS `number` (ADR-0003 R2).

## Commits and PRs

- Tracker: GitHub Issues. Branch: `<type>/<issue#>-<slug>`, e.g. `feat/12-duplicate-detection`. The OpenSpec change id equals `<slug>`.
- Commits: Conventional Commits with the module as scope, e.g. `feat(intake): detect duplicate applications`.
- PR title: same format as a commit subject. PR body follows `.github/pull_request_template.md` and contains `Closes #N`.
- No AI attribution: no `Co-Authored-By` trailers for agents, no "Generated with" lines.
- Agents never approve or merge.

## Output requirements

State the specs relied on, the change folder, the tasks done, and any spec gaps found.
