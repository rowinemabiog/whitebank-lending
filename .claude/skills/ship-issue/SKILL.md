---
name: ship-issue
description: >-
  Ship one GitHub issue end to end in its own worktree, so several sessions can run in
  parallel: grill the user, propose and verify an OpenSpec change, implement, review,
  manually test, archive and open the PR, then handle PR comments and pre-merge rebases.
  Resumes from the issue's state label. Use for "ship issue", "/ship-issue <n>", or
  "/ship-issue" with no number to see what is ready.
---

# ship-issue

One issue = one OpenSpec change = one branch `<type>/<n>-<slug>` = one worktree = one
session. The human answers the grill and merges PRs; everything between runs without
stopping. AGENTS.md (Working process, Non-negotiables) still applies in full; this skill
only says how to run it in parallel.

`<skill-dir>` is this skill's folder. Resolve it to an absolute path before running
`wt.sh` or putting it in a subagent prompt.

## State: issue labels

`ready` → `proposing` → `needs-approval` → `approved` → `implementing` → `in-review`,
plus `blocked-human`. Exactly one state label at a time; swap with
`gh issue edit <n> --remove-label <old> --add-label <new>`. Labels are the source of
truth for the stage; `tasks.md` checkboxes are the source of truth for progress.

Dashboard: `gh issue list --label <state>` per state, or with no number this skill prints
all of them.

## Step 0: where am I

Work out the issue number from the argument, or from `ISSUE=` in `.env.wt` in the repo
root.

- **No number, main checkout:** print open issues grouped by state label, mark each
  `ready` issue whose blockers are all closed, show `<skill-dir>/wt.sh ls`, and stop.
- **Main checkout** (`.env.wt` absent) with a number: run **Start** below, then stop.
  Never implement in the main checkout.
- **Worktree:** route by the issue's state label:

  | Label                                  | Do                                                       |
  | -------------------------------------- | -------------------------------------------------------- |
  | `ready`, `proposing`, `needs-approval` | Plan                                                     |
  | `approved`, `implementing`             | Build (resume at the first unchecked task)               |
  | `in-review`                            | Review                                                   |
  | `blocked-human`                        | read the last issue comment, ask the user how to proceed |
  | issue closed (PR merged)               | offer `<skill-dir>/wt.sh rm <n>` from the main checkout  |

## Start (main checkout)

1. `gh issue view <n>`. Blockers are GitHub's blocked-by links:
   `gh api repos/{owner}/{repo}/issues/<n>/dependencies/blocked_by --jq 'map({number,state})'`.
   Any still open → say which and stop.
2. Count issues labelled `proposing`, `needs-approval`, `approved` or `implementing`. At 3
   or more, say so and ask before starting another; never go past 5.
3. List `openspec/changes/*/specs/*` in every other worktree (`<skill-dir>/wt.sh ls`). If
   one already changes a spec capability this issue will change, say so and stop: two
   open changes never touch the same capability.
4. Branch type: `fix` for a `bug` issue, `chore` for `tooling`, otherwise `feat`. Slug:
   kebab case from the issue title, at most 5 words.
5. `<skill-dir>/wt.sh new <n> <type>/<n>-<slug>`. Print its `start:` line for the user to
   run in a new terminal pane.

## Plan (worktree)

Label `proposing`.

1. **Read.** The issue, the specs and ADRs it touches, the PRD section for each `LND-*` ID
   (grep, never read the PRD whole), and its prototype screens (`SCREENS.<route>`, never
   read the prototype whole). Use an `Explore` subagent if this needs more than a few
   lookups.
2. **Gap table.** One row per `LND-*` ID: status (`done` / `partial` / `missing`),
   evidence (file:line), gap. All `done` → comment that on the issue, label
   `blocked-human`, stop.
3. **Grill.** Label `needs-approval` and notify the user ("#<n> needs your answers"; see
   Notify). Then grill on the gaps with the `mattpocock-skills:grilling` skill. If it is
   not installed, do the same by hand: rounds of numbered questions, each with your
   recommended answer, asking every question whose prerequisites are settled, until
   nothing is left assumed. An issue labelled `foundation` gets a full grill: it sets
   patterns every later issue copies. Any other issue gets a gap-only grill: ask only what
   the specs, ADRs, PRD and prototype do not already answer.
4. **Propose.** Run `/openspec-propose` with change id = `<slug>`. Its "stop and wait for
   a new request" ending does not apply here: continue with step 5. Write every grill
   decision into `design.md` under `## Decisions` (decision + why) and `## Rejected`
   (alternative + why not), so later stages and reviewers read them from disk.
5. **Verify.** Run the `proposal-verifier` agent. REJECT → fix the cited problem and run it
   once more. A second REJECT, or ESCALATE → stop (see Stop rules).
6. **Commit** `docs(<module>): propose <slug>` with `Refs #<n>`. Label `approved` and go
   straight to Build. The grill plus APPROVE is the approval; there is no other gate.

## Build (worktree)

Label `implementing`. Base ref is always `origin/main`, never local `main` (worktrees
share refs, so local `main` is whatever the main checkout last pulled).

1. **Implement** with `/openspec-apply-change`. For a change with several unrelated task
   groups, give each group to a `general-purpose` subagent (model `opus`) with: the
   worktree path, its task IDs, the change folder, and this sentence: "On ambiguity, a
   missing tool, or a task that contradicts the proposal, return `BLOCKED: <one line>`
   instead of improvising." Groups run one after another, never in parallel in one tree.
   Each subagent checks off its tasks in `tasks.md` as it finishes them.

   1b. **Cleanup passes**, on the uncommitted diff, in order:
   - **Ponytail.** Run the `ponytail:ponytail-review` skill on the diff. Apply only
     findings that save more than ~50 lines; skip the rest.
   - **Comments.** Run the `no-comments` skill with its default diff scope. Do not ask its
     step 6 question: keep each constraint comment and list the suggested encoding under
     "Held for reviewer" in the PR body.

   A skill that is not installed: skip that pass and say so under Verification → "Not
   verified" in the PR body.

2. **Checks.** A `general-purpose` subagent (model `sonnet`, effort `low`) runs, in order:
   - `pnpm --filter @whitebank-lending/api openapi:emit` (only when the API changed);
   - `pnpm format:check`;
   - `pnpm turbo run lint typecheck build test` (what CI runs);
   - `pnpm exec openspec validate --all --strict`.

   It returns PASS/FAIL and, per failure, the command and the 3–8 most relevant lines.
   Fix and re-run; still failing after 2 fix rounds → stop.

3. **Commit** the implementation as `feat(<module>): <summary>` (body: what and why,
   `Refs #<n>`). The reviews below read commits (`origin/main...HEAD`), so commit first;
   fold every later fix into this commit with `git commit --amend --no-edit` and re-run
   step 2.
4. **Spec review.** A fresh `general-purpose` subagent runs `/spec-review <slug>`. Fix
   blocking findings.
5. **Code review.** A fresh `general-purpose` subagent runs `/code-review` with no
   conversation history. Sort each finding yourself:
   - **apply**: you are confident it is right. Fix it, amend, re-run step 2.
   - **hold**: plausible but uncertain. Do not apply; list it under "Held for reviewer".
   - **reject**: wrong. List it with the reason under "Held for reviewer".
6. **Manual test.** Read ports from `.env.wt`. Run
   `pnpm --filter @whitebank-lending/api migration:run` and `pnpm --filter @whitebank-lending/api db:seed`, then start in the background the
   api (`pnpm --filter @whitebank-lending/api dev`) and, when a screen is affected, the
   staff app (`PORT=<STAFF_PORT> pnpm --filter @whitebank-lending/staff dev`). Never use
   ports 3000/3001; those belong to the main checkout.
   - **Find the screens.** Grep `apps/staff` for callers of the changed endpoints and for
     screens that show the changed data. A backend-only change still counts when a screen
     shows its effect (an error the page surfaces, a value now computed differently, a
     list that changes). No `.tsx` in the diff is never on its own a reason to skip.
   - **Walk** every Scenario: API-only through Swagger at `/docs` or `curl` (no screenshot
     of raw output), UI through Chrome (load the `claude-in-chrome` skill). One screenshot
     per affected screen or state, including error states. Screenshots only, never a GIF.
   - **Proof per fix.** One `fix-<n>-*.png` for each finding step 5 applied whose effect
     shows in the staff app. Every other applied fix gets `NO-UI: <reason>` in the PR body.
   - Nothing to capture: name the screens you checked in the PR body.

   Save to `.captures/` in the worktree. Stop the servers afterwards.

7. **Archive.** `/openspec-archive-change <slug>`, check what changed in
   `openspec/specs/`, and commit `docs(<module>): archive <slug> …` with `Refs #<n>`.
8. **Sync and push.** Run **Pre-merge sync** below, then `git push -u origin HEAD`.
9. **PR.** `gh pr create --base main` with a Conventional Commits title. The body follows
   `.github/pull_request_template.md` with `Closes #<n>` and lists the `.captures/` file
   paths and `NO-UI:` fixes. When anything was held or rejected, add a
   `## Held for reviewer` section after Verification: held findings and constraint
   encodings as `file:line` + one line each, then rejected findings with the reason.
   No AI attribution (AGENTS.md). Label `in-review` and notify the user ("#<n> PR
   ready: <url>", plus "<k> held for you" when k > 0).

## Review (worktree)

Runs when the user re-invokes `/ship-issue <n>` on an `in-review` issue.

1. Fetch human feedback: `gh pr view --comments` and unresolved review threads
   (`gh api graphql`, `reviewThreads`). Fix each.
2. Re-run Build step 2, then commit `fix(<module>): address review` (one commit per
   round of feedback) and re-run Build step 5 on the new commit.
3. **Pre-merge sync**, then `git push --force-with-lease`. Only after the push, reply on
   each thread and resolve the ones you fixed.
4. No feedback but `main` moved: just run **Pre-merge sync** and push. The user merges
   one PR at a time; every PR is rebased onto the latest `main` before its merge.

## Pre-merge sync

1. `git fetch origin main`. Already contains `origin/main` → done.
2. `git rebase origin/main`. Never merge `main` in. Conflicts:
   - `apps/api/openapi.json`: take either side, then regenerate with `openapi:emit`.
   - `app.module.ts` imports: keep both.
   - Anything else whose intent is unclear: `git rebase --abort` and stop.
3. **Migration order.** Git never conflicts on two new migration files, so check every
   time: if any migration this branch adds has a timestamp older than the newest one in
   `origin/main`, rename it (file name, class name and `name` property) to the current
   timestamp; it is unmerged, so this is allowed. Then `<skill-dir>/wt.sh resetdb <n>`,
   because this worktree's database already ran it under the old name.
4. `pnpm install` if `pnpm-lock.yaml` changed. Re-run Build step 2 checks; they must pass
   before pushing.

## Bug issues (`bug` label)

Plan: replace the gap table with a root-cause pass (repro steps, root cause at file:line,
every caller of the function you will touch, whether the spec states the behavior
wrongly), then grill on the fix.

- **Spec is right** (the usual case): no OpenSpec change. Skip Plan steps 4–6; record the
  grill decisions in the PR body. Build: write a failing test that reproduces the bug,
  fix at the root, see it pass. Skip Build steps 4 and 7. Commit `fix(<module>): …`.
- **Spec is wrong:** run the feature path above, with a change that corrects the spec.

## Notify

Use the `PushNotification` tool (load it with ToolSearch). If it is unavailable, run
`osascript -e 'display notification "<message>" with title "ship-issue"'`.

## Stop rules

Stop, label `blocked-human`, post one issue comment saying what blocked and what decision
is needed, and notify the user, when:

- `proposal-verifier` rejects twice, or escalates;
- checks still fail after 2 fix rounds;
- a spec gap or an ADR conflict appears;
- the work needs a dependency the proposal does not name;
- a subagent returns `BLOCKED:`;
- a rebase conflict's intent is unclear.

Stopping frees the slot: the user can start another issue while this one waits.

## Environment rules

- Each worktree has its own database (`whitebank_lending_<n>`), `apps/api/.env`,
  `apps/staff/.env` and ports, all written by `wt.sh new` and listed in `.env.wt`.
- All worktrees share one Postgres container. Run `docker compose` only from the main
  checkout; `docker compose up` in a worktree would start a second Postgres on 5432.
- Never commit `.env*` files or `.captures/`.
