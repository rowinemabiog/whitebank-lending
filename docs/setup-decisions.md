# WhiteBank Lending: project setup decisions

Grilling session, 28 November 2026. It records how the setup guide (spec-driven, Claude Code-assisted workflow) applies to WhiteBank Lending.

**Sources:** `whitebank-lending-prd.md` (Draft v0.1) and the setup-guide artifact. No other repo was used as a reference.

---

## Where we deviate from the guide

| Guide default                        | WhiteBank Lending                                        | Why                                                                                                                  |
| ------------------------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Node 22, pnpm 9.15.9                 | Node 24 (`.nvmrc`, `engines >=24`), pnpm 10 via corepack | Node 24 is the active LTS; 22 is in maintenance                                                                      |
| `apps/api, web, admin, backoffice`   | `apps/api`, `apps/staff`                                 | Borrower UI lives in the existing WhiteBank apps; config is a section of the staff app (PRD 5.1); console is Phase 2 |
| `packages/core, contracts, base, ui` | No packages at start (keep the `packages/*` glob)        | One consumer each; the OpenAPI spec is the contract                                                                  |
| Seed specs for 2–3 existing features | Seed none                                                | Greenfield: specs should describe built, tested behaviour                                                            |
| PostgreSQL 15+                       | PostgreSQL 17                                            | Within the guide's range, current major                                                                              |

Everything else follows the guide: NestJS 11, TypeScript 5, TypeORM 0.3, class-validator, Swagger, throttler, `decimal.js`, RFC 9457, Jest; Next.js 16, React 19, Tailwind 4, shadcn/ui, react-hook-form + Zod, Vitest, ESLint 9; Turborepo, GitHub Actions, OpenSpec.

---

## Decisions

### Round 1: foundations

| #   | Decision                                                                                                                                              | Rationale                                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | **New standalone repo** `whitebank-lending`. Backoffice identity, audit and notifications are consumed over API/OIDC, not shared code                 | Own deployment and release phasing; NFR-016 wants it sellable on its own   |
| 2   | **Modular monolith**: one NestJS `apps/api`, one Nest module per PRD module                                                                           | Phase 1 is one bank, one deployment; split modules out when a buyer asks   |
| 3   | **Node 24, pnpm 10**, rest of the guide stack unchanged                                                                                               | See deviations                                                             |
| 4   | **No seeded specs**; the first archived changes create them                                                                                           | PRD specs would have no code behind them and fail `/spec-review`           |
| 5   | **Every spec Requirement cites its PRD ID** (`Requirement: Duplicate detection (LND-INT-005)`); `config.yaml` rule, enforced by the proposal-verifier | Traceability and Phase 1 coverage tracking; cheap now, painful to backfill |
| 6   | **PRD lives at `docs/prd/whitebank-lending-prd.md`**, listed in AGENTS.md as a plain path (no `@` import). Precedence: specs > ADRs > PRD             | 75KB; `@` imports load into every session (guide lesson #1)                |
| 7   | **GitHub: private repo under the work account `rowinemabiog`** (not the `whitecloakph` org): `rowinemabiog/whitebank-lending`                         | Changed after the session at the user's request                            |

### Round 2: structure and conventions

| #   | Decision                                                                                                                                                                                                                                                                                                      | Rationale                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | **Two apps**: `apps/api` (`@whitebank-lending/api`), `apps/staff` (`@whitebank-lending/staff`), one Next.js app for all nine roles                                                                                                                                                                            | PRD 4 and 5.1: one shell, one navigation                                              |
| 2   | **Zero packages.** Nest Swagger emits `openapi.json`; the staff app generates types with `openapi-typescript`. shadcn components in `apps/staff/components/ui`                                                                                                                                                | PRD 9.4 requires OpenAPI anyway; it is also the contract for the mobile and web teams |
| 3   | **Naming**: Nest modules use kebab-case PRD module names (`intake`, `decisioning`, `collections`, …). Specs are flat and module-prefixed (`openspec/specs/intake-duplicate-detection/`). Modules are created by the first change that needs them                                                              | `openspec archive` misses nested specs (guide lesson); 1:1 map from spec to code      |
| 4   | **ADRs 0001–0003** (see the ADR list below)                                                                                                                                                                                                                                                                   | Record only what is decided; the rest is written when its first change arrives        |
| 5   | **Setup "done" line**: the guide's 8 steps + `GET /health` + a staff page calling it + `docker-compose.yml` (Postgres 17 only) + TypeORM migrations wired + green CI, then the dry run                                                                                                                        | Smallest base that exercises the whole loop                                           |
| 6   | **CI**: GitHub Actions, `turbo run … --affected`. Required: lint, typecheck, test (Jest e2e on a Postgres service container), build, `openspec validate --all --strict` when `openspec/` changes                                                                                                              | Guide: only run jobs the diff touches                                                 |
| 7   | **Conventions**: Conventional Commits with the module as scope (`feat(intake): …`); PR title in the same format; **tracker is GitHub Issues** (no Jira); branch `<type>/<issue#>-<slug>`; OpenSpec change ID = branch slug; `Closes #N` in the PR body; labels per PRD module; **no AI attribution trailers** | One ID links issue, branch, change folder and PR                                      |

### Round 3: process and quality

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                               | Rationale                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Dry-run ticket: `LND-PLT-005` holiday calendar, read side.** `holidays` table (with `tenant_id`) seeded by migration; `GET /v1/calendar/business-day?from=…&days=…`. Scenarios: weekend skip, holiday skip, other tenant's holiday ignored. No editing UI                                                                                                                                                            | Small, deterministic, needed by every SLA and due date; tests ADR-0002 R1. Branding (PLT-003) is blocked on the theming source; reason codes (DEC-007) drag in maker-checker |
| 2   | **AGENTS.md non-negotiables**, beyond "never approve or merge" and "follow the ADRs": (1) synthetic data only: no real names, IDs or bureau data in code, seeds, fixtures or prompts; (2) live provider mode never enabled outside production; (3) never edit a merged migration; (4) no new dependency unless the proposal names it and says why; (5) no secrets, `.env.example` only; (6) no AI attribution trailers | PRD 9.5, `LND-IH-007`, `LND-IH-008`                                                                                                                                          |
| 3   | **Tests**: API in Jest; one supertest e2e per spec Scenario against real Postgres, **named after the Scenario**; unit tests only for branching logic. Staff app: Vitest + Testing Library for components with logic. No Playwright yet                                                                                                                                                                                 | `/spec-review` can grep from Scenario to test                                                                                                                                |
| 4   | **Review tooling**: the guide's `spec-review`, `code-review` and `proposal-verifier`, close to verbatim. code-review and the verifier **read `docs/adr/` at runtime**; the verifier also **rejects Requirements without a valid `LND-*` ID**                                                                                                                                                                           | New ADRs apply without editing the skills                                                                                                                                    |
| 5   | **ADR-0004 API conventions**: URI versioning `/v1`; Swagger at `/docs` outside production; global filter returning `application/problem+json` (RFC 9457); class-validator DTOs                                                                                                                                                                                                                                         | PRD 9.4: versioned APIs, 12-month deprecation, OpenAPI                                                                                                                       |
| 6   | **Lint and format**: one root ESLint 9 flat config + Prettier. No husky or lint-staged; CI is the gate                                                                                                                                                                                                                                                                                                                 | Fewer moving parts                                                                                                                                                           |

---

## ADRs to write at setup

| ADR                              | Rules                                                                                                                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0001 Modular monolith**        | R1 one Nest module per PRD module. R2 a module never imports another module's entities or repositories, only its exported service or events                                                  |
| **0002 Tenancy**                 | R1 every table has `tenant_id NOT NULL`. R2 no bank-specific code; every bank setting lives in versioned config (P1, `LND-NFR-007`)                                                          |
| **0003 Core boundary and money** | R1 no balances, schedules or accruals stored as system of record; quotes come from the core calculation API (P2). R2 money is `numeric` in PG and `decimal.js` in TS, never `float`/`number` |
| **0004 API conventions**         | R1 URI versioning `/v1`. R2 RFC 9457 problem+json errors via a global filter. R3 OpenAPI via Swagger, served at `/docs` outside production                                                   |

---

## Deferred, and when to revisit

| Item                                                                                                                          | Add when                                                  |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| ADR: integration hub and provider modes (adapter contract, simulated/sandbox/live, conformance suite; `LND-IH-001`–`009`)     | First external adapter (bureau, KYC, AML…)                |
| ADR: config versioning and maker-checker (draft → review → publish, pinned per application; `LND-PC-005`/`006`, `LND-WF-005`) | First configurator change (products, rules, reason codes) |
| Backoffice SSO and MFA for staff (`LND-PLT-001`); simulated sign-in until then (ADR-0006)                                     | Backoffice identity interface is known                    |
| Integration hub skeleton and simulators                                                                                       | First adapter                                             |
| Mailpit (local mail catcher, PRD 9.5)                                                                                         | First notification change                                 |
| `packages/ui`                                                                                                                 | A second frontend exists                                  |
| `eslint-plugin-boundaries` enforcing ADR-0001 R2                                                                              | A second Nest module exists                               |
| Playwright                                                                                                                    | First multi-step staff flow (F1–F8)                       |
| Holiday calendar editing UI                                                                                                   | Config versioning ADR is in place                         |
| Platform console app, multi-tenant isolation (`LND-PLT-002`)                                                                  | Phase 2                                                   |
| Pre-commit hooks                                                                                                              | Only if CI failures from trivial lint become a real cost  |
| GitHub Projects board                                                                                                         | Someone asks for one                                      |

## Open questions (facts we don't have yet)

| Question                                                                    | Blocks                                               |
| --------------------------------------------------------------------------- | ---------------------------------------------------- |
| What auth mechanism does the WhiteBank backoffice expose (OIDC? which IdP?) | Staff auth ticket                                    |
| Where does "WhiteBank app theming" come from, and in what format?           | `LND-PLT-003` tenant branding                        |
| Access details for the WhiteBank core sandbox White Cloak runs (PRD 9.5)    | Any core integration: products, calculation, booking |

---

## Next steps

1. Create the repo (`rowinemabiog/whitebank-lending`, private); corepack + pnpm 10; turbo + typescript as root dev deps.
2. Scaffold `apps/api` (Nest 11, `/v1/health`, Swagger, problem+json filter, TypeORM + migrations) and `apps/staff` (Next 16, a page calling health).
3. `docker-compose.yml` with Postgres 17; `.env.example`.
4. Copy this PRD to `docs/prd/`; write ADRs 0001–0004.
5. `openspec init --tools claude`; `config.yaml` with project context and rules (GIVEN/WHEN/THEN, behaviour not implementation, test task per Scenario, `LND-*` ID per Requirement).
6. AGENTS.md (source of truth, "Where to edit", process, non-negotiables, conventions, required output); CLAUDE.md as a one-line pointer.
7. Skills `spec-review` and `code-review`; agent `proposal-verifier`; `.github/pull_request_template.md`.
8. CI workflow.
9. Dry run with the `LND-PLT-005` holiday calendar; fix AGENTS.md, skills or config wherever the agent goes wrong.

---

## Implementation notes (setup build, 28 Nov 2026)

- **Pinned to the guide's majors** although newer ones exist: NestJS 11 (12 is out), TypeORM 0.3 (1.x out), TypeScript 5 (7 out), ESLint 9 (10 out), `@nestjs/swagger`/`@nestjs/typeorm` 11. Upgrading is a separate, deliberate change.
- **OpenSpec 2.2** (root dev dependency) generates **skills**, not the guide's `/opsx:*` commands: `/openspec-explore`, `/openspec-propose`, `/openspec-apply-change`, `/openspec-archive-change`, `/openspec-sync-specs`, `/openspec-update-change`, `/openspec`. Files live in `.agents/skills/`, symlinked from `.claude/skills/`.
- **ADR files** are `docs/adr/NNNN-<slug>.md` (four digits).
- **Health endpoint** is `GET /v1/health` (runs `SELECT 1`), skips the throttler.
- **Throttler** is on globally (100 req/min); per-route limits when borrower-facing endpoints land.
- **`openapi.json` is committed**; an e2e test fails when it is stale (`pnpm --filter @whitebank-lending/api openapi:emit` regenerates). The staff app generates `lib/api-types.ts` from it (gitignored).
- **Prototype** (the team's Claude Design staff-app prototype) is committed at `docs/prototype/whitebank-lending-prototype.html` as context. Precedence: specs > ADRs > PRD > prototype.
- **Not installed yet** (add with first use): `decimal.js` (first money field), shadcn/ui init, react-hook-form + Zod (first form), Vitest (first staff component with logic).
