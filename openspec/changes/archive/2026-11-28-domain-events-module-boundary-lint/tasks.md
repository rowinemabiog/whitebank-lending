# Tasks

## 1. Event contract and bus

- [x] 1.1 Create `apps/api/src/common/events.ts` with `DomainEvents`, the seven payload types, `LoanTerms` and `DomainEvent<N>`, per design.md "Envelope" and "Payloads". Verify: `pnpm --filter @whitebank-lending/api typecheck` passes.
- [x] 1.2 In the same file, add `EventBus` (`publish`, `on`, `onModuleDestroy`) and `@Global() EventsModule` per design.md "Bus API". Import `EventsModule` in `app.module.ts`. Verify: typecheck passes, and `openapi.json is up to date` still passes with no diff.
- [x] 1.3 Add `apps/api/src/common/events.spec.ts`: after `onModuleDestroy`, a publish reaches no handler. Verify: the spec passes.
- [x] 1.4 In `apps/api/test/platform-domain-events.e2e-spec.ts`, add the test-only `PublisherModule` (with `POST /test-events`) and the subscriber modules per design.md "Tests", then the e2e test `Subscriber in another module receives the payload`. Verify: it passes.
- [x] 1.5 Add the e2e test `Every subscriber receives the event`. Verify: it passes.
- [x] 1.6 Add the e2e test `Subscriber receives the publisher's tenant`. Verify: it passes.
- [x] 1.7 Add the e2e test `Throwing subscriber does not affect other subscribers`. Verify: it passes.
- [x] 1.8 Add the e2e test `Throwing subscriber does not affect the publisher's response`, calling `POST /test-events` through supertest. Verify: it passes.
- [x] 1.9 Add the e2e test `Slow subscriber does not delay the publisher`. Verify: it passes.
- [x] 1.10 Add the e2e test `Subscriber failure is logged without personal data`. Verify: it passes.

## 2. Module boundary lint

- [x] 2.1 Add `eslint-plugin-boundaries@^7.4.5` to the root devDependencies (`pnpm add -Dw eslint-plugin-boundaries`). Verify: `pnpm install --frozen-lockfile` succeeds.
- [x] 2.2 Add `apps/api/src/platform/index.ts` (`PlatformModule`, `BusinessDaysService`) and import `PlatformModule` from `./platform` in `app.module.ts`. Verify: typecheck passes.
- [x] 2.3 Add the `boundaries` block for `apps/api/src/**/*.ts` to `eslint.config.mjs`, per design.md "Boundary lint". Verify: `pnpm lint` passes on the current tree.
- [x] 2.4 Add the e2e test `Deep import of another module's entity fails lint`, using the ESLint CLI on stdin per design.md "Tests". Verify: it passes.
- [x] 2.5 Add the e2e test `Import of another module's index passes lint`. Verify: it passes.
- [x] 2.6 Add the e2e test `Shared code importing a module fails lint`. Verify: it passes.

- [x] 2.7 After code review: `turbo.json` lists `eslint.config.mjs` as a global dependency so lint is not replayed from cache; relative imports ending in `.js` are banned (they do not resolve, so boundaries cannot see them); the bus lifts Node's 10-listener warning; the lint test helper fails with ESLint's stderr when ESLint crashes. Verify: `pnpm lint` rejects `'../common/money.js'` and the e2e suite passes.

## 3. Docs

- [x] 3.1 Amend the Consequences of ADR-0001: `eslint-plugin-boundaries` enforces R2 on `apps/api/src`, `src/common` is shared code any module may import, and modules hand off work through `common/events.ts`. Verify: `pnpm format:check` passes.
- [x] 3.2 Add `docs/adr/0005-domain-events.md` covering:
  - in-process, at-most-once delivery;
  - publishing after commit;
  - subscribers isolated, with the failure log fields;
  - personal data allowed in payloads, never logged;
  - payload changes by addition only, named in the proposal that makes them;
  - the outbox as the upgrade path and the `LND-NFR-005` gap.

  Verify: `pnpm format:check` passes.

- [x] 3.3 Update the AGENTS.md `src/common` row: plain helpers plus the one global `EventsModule` (events). Verify: `pnpm format:check` passes.

## 4. Integration check

- [x] 4.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test --force` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.

## Workflow follow-up

- `/spec-review`, then a manual check (no visible endpoint: add a deep import to a scratch file and see `pnpm lint` fail, then delete it), then `/code-review` in a fresh subagent. Repeat until each is clean.
- `/openspec-archive-change`, then check what changed in `openspec/specs/`.
- Pre-merge sync, push, and open the PR with `Closes #6`.
