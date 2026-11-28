# Tasks

## 1. API: tenant name on the staff profile (contract first)

- [x] 1.1 Add the `Tenant` entity (`tenants`: `tenant_id uuid` PK, `name text NOT NULL`) in `apps/api/src/platform/tenant.entity.ts` and register it in `platform.module.ts`. Generate `CreateTenants` with `migration:generate`. Verify `migration:run` applies it to the worktree database.
- [x] 1.2 Hand-write the `SeedPhase1Tenant` migration: tenant `00000000-0000-4000-8000-000000000001` → `Kalinaw Bank`, and `down` deletes it. Verify `migration:run`, `migration:revert`, then `migration:run` again all succeed.
- [x] 1.3 Add `tenantName` to `StaffProfileDto` (with `@ApiProperty`). `MeController` reads it with `findOneByOrFail({ tenantId: staff.tenantId })`. Regenerate `apps/api/openapi.json` with `openapi:emit`, and verify the diff adds only `tenantName`.
- [x] 1.4 Update the Jest e2e test "Profile is returned" to expect tenant name `Kalinaw Bank`. Add "Another tenant's user gets their own tenant name": insert a `tenants` row `Second Test Bank` for the random tenant, remove it in `afterEach`, and expect that name rather than `Kalinaw Bank`. Verify `pnpm --filter @whitebank-lending/api test` passes.

## 2. Staff app: dependencies and test runner

- [x] 2.1 Add `openapi-fetch` (dependency) and `@playwright/test` (devDependency) to `apps/staff/package.json`, with a `test` script `playwright test`. Add `test-results/` and `playwright-report/` to `.gitignore`. Verify `pnpm install` succeeds and `pnpm --filter @whitebank-lending/staff exec playwright --version` prints a version.
- [x] 2.2 Write `apps/staff/playwright.config.ts` as in design.md, Tests:
  - Chromium only, `workers: 1`, `testDir: 'e2e'`;
  - two `webServer` entries: api with `migration:run` then `start` and `IDENTITY_MODE=simulated`; staff with `pnpm dev --port`;
  - ports `STAFF_PORT+5` and `API_PORT+5` from `.env.wt` when present, else 3005 and 3006.

  Verify an empty `e2e/platform-staff-shell.spec.ts` with one placeholder test that loads `/sign-in` runs green.

- [x] 2.3 Update `turbo.json`: `@whitebank-lending/staff#test` depends on `^build` and `@whitebank-lending/api#test`. Update `.github/workflows/ci.yml`: add `pnpm --filter @whitebank-lending/staff exec playwright install --with-deps chromium` before the turbo step. Verify `pnpm turbo run test --dry-run` lists api#test before staff#test.

## 3. Staff app: tokens, fonts and API client

- [x] 3.1 Port the prototype `:root` variables, with the "Retail Back Office" overrides, into a Tailwind 4 `@theme` in `apps/staff/app/globals.css`: colours `--color-*`, radii, shadows, fonts. Load Manrope, Bricolage Grotesque and JetBrains Mono through `next/font/google` in `app/layout.tsx`. Verify `pnpm --filter @whitebank-lending/staff build` succeeds and a `bg-ink-800` element renders `#2D2D3D`.
- [x] 3.2 Add `apps/staff/lib/api.ts`: an `openapi-fetch` client over `lib/api-types.ts` with `baseUrl: API_URL`, and `authed()`, which adds `Authorization: Bearer <wb_session>`. Verify `pnpm --filter @whitebank-lending/staff typecheck` passes with a typed call to `/v1/me`.
- [x] 3.3 Add `apps/staff/lib/nav.ts`:
  - the prototype `NAV` without the Phase 2 item;
  - `LANDING` as in design.md;
  - `navFor(roles)`, `landingFor(roles)`, `findRoute(route)`.

  Verify by typecheck. The behavior is covered by the Scenario tests in section 5.

## 4. Staff app: sign-in, session and sign out

- [x] 4.1 Add `apps/staff/lib/session.ts`:
  - the cookie name and options (httpOnly, `SameSite=Lax`, `Secure` in production, `expires` = `expiresAt`);
  - `getMe()` wrapped in React `cache()`, which redirects to `/sign-in` on 401;
  - Server Actions `signIn(formData)`: post, set the cookie, redirect to `landingFor(roles)`;
  - `signOut()`: `DELETE /v1/auth/sessions/current` with errors ignored, delete the cookie, redirect to `/sign-in`.

  Verify by typecheck. The behavior is covered by 4.3–4.4 and 5.x.

- [x] 4.2 Add `apps/staff/proxy.ts`: redirect to `/sign-in` when `wb_session` is absent. The matcher excludes `/sign-in`, `/_next/*` and `favicon.ico`. Delete `apps/staff/app/page.tsx`.
- [x] 4.3 Add `apps/staff/app/sign-in/page.tsx`. It lists `GET /v1/auth/simulated-users` (display name and title) as buttons that submit `signIn`. It shows a message when the list or sign-in returns 403, and when sign-in returns 401. Write the Playwright tests "Sign-in page lists the simulated personas" and "Unauthenticated visitor is sent to sign-in", and verify both pass.
- [x] 4.4 Write the Playwright tests "Visitor with a revoked session is sent to sign-in" (revoke the cookie's token through the api port, then open `/queues`) and "Sign out clears the session and returns to sign-in" (then `/booking` goes to sign-in, and `GET /v1/me` with the old token returns 401). Verify both pass once section 5's shell exists, and finish them in 5.5.

## 5. Staff app: shell, navigation and routes

- [x] 5.1 Add `apps/staff/components/icon.tsx`, holding the prototype `IP` SVG paths for every `RICON` nav route plus `out`, and `page-header.tsx` (group eyebrow, icon tile, title, description). Verify by typecheck.
- [x] 5.2 Add `apps/staff/app/(shell)/layout.tsx`:
  - sidebar: brand, `nav-links.tsx` (client component; `usePathname` sets the active item) fed with `navFor(me.roles)`, and the user block with a sign-out form;
  - top bar: `breadcrumb.tsx` (client component), tenant initials and `tenantName`, user chip;
  - compliance: the "Read-only access" banner.

  Session reads sit inside `<Suspense>`. Write the Playwright tests "Header shows the tenant name and signed-in user", "Compliance sees the read-only notice", "Branch officer sees only My work and Applications" and "Compliance sees every group", and verify they pass.

- [x] 5.3 Add `apps/staff/app/(shell)/page.tsx` (`/` → `redirect(landingFor(me.roles))`). Write the Playwright tests "Each role lands on its landing page" (all nine personas) and "Opening the root goes to the landing page", and verify they pass.
- [x] 5.4 Add `apps/staff/app/(shell)/[route]/page.tsx` (unknown → `notFound()`; not allowed → redirect to the landing page; otherwise `PageHeader` plus "Not in this release") and `app/(shell)/not-found.tsx` ("Not found" with a link to the landing page). Write the Playwright tests "An unbuilt screen says it is not in this release", "A route outside the role's navigation goes to the landing page" and "An unknown route shows not found", and verify they pass.
- [x] 5.5 Run the full staff suite with `pnpm --filter @whitebank-lending/staff test`. Verify all 13 shell Scenario tests, including 4.4's, pass, each test title equals its Scenario name, and the 2.2 placeholder test is gone.

## 6. Docs and integration checks

- [x] 6.1 Update `docs/setup-decisions.md`: Round 3 #3 now says staff UI e2e tests use Playwright (`apps/staff/e2e/`), one per Scenario; remove the deferred "Playwright" row; reword the "Not installed yet" Vitest note to "Vitest (first staff component with logic that needs a unit test)". Add to AGENTS.md "Where to edit" a row for staff e2e tests (`apps/staff/e2e/*.spec.ts`, Playwright). Add to `README.md` Run locally the one-time `pnpm --filter @whitebank-lending/staff exec playwright install chromium`. Verify `pnpm format:check` passes.
- [x] 6.2 Run `pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`, and verify both are green.

## Workflow follow-up

- Spec review, code review and the manual test through Chrome (sign-in, each role's landing and nav, not-in-release, not-found, sign out), with captures in `.captures/`.
- Archive the change and check `openspec/specs/platform-staff-shell/` and the `platform-staff-identity` diff.
