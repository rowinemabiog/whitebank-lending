# Design: staff app shell with role-filtered navigation

## Context

See proposal.md (Why). Current state:

- **API (#7, merged).**
  - `POST /v1/auth/sessions` takes `{ username }` and returns `{ token, expiresAt, roles }`. It works only when `IDENTITY_MODE=simulated` and not in production. The token lasts a fixed 8 hours.
  - `GET /v1/auth/simulated-users` is public and returns `{ username, displayName, title }[]`.
  - `DELETE /v1/auth/sessions/current` revokes the token (204).
  - `GET /v1/me` returns `{ username, displayName, title, unit, roles }`.
  - The seeded opssup user holds `['ops','opssup']`.
  - There is no tenant name anywhere. #7's design rejected adding it to `/me` because "no tenant configuration exists".
- **Staff app:** Next 16.4 with `cacheComponents: true` and `partialPrefetching: true`, plus Tailwind 4.
  - It has one page that calls `/v1/health`. `API_URL` is server-only.
  - Next 16 calls middleware `proxy.ts`.
  - With Cache Components, reading `cookies()` outside a `<Suspense>` boundary is a build error, and a Server Component render cannot set or delete cookies. Only Server Actions, Route Handlers and the proxy can (`node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md`).
- **Prototype.**
  - `const NAV` (8 groups; each item is `[route, label, roles, phase2?]`).
  - `USERS.<key>.land`.
  - `:root` tokens plus the later "Retail Back Office look and feel" overrides.
  - `render()` (shell markup), `IP`/`RICON` (inline SVG icons), `SCREENS.notfound`, `head()` (page header).
  - It has no sign-in screen.

## Goals / Non-Goals

**Goals:** after this change, a feature issue adds a screen by creating `app/(shell)/<route>/page.tsx` plus a `loading.tsx` beside it (Next 16 with Cache Components needs a Suspense boundary per page segment that reads the session; `[route]/loading.tsx` re-exports `(shell)/loading.tsx`) and nothing else. The shell, auth, navigation and API client are already in place.

**Non-Goals:**

- authorisation in the UI: the API enforces roles (ADR-0006 R3/R4), and the UI only hides;
- responsive or mobile layout;
- dark theme;
- shadcn setup, which waits for the first form;
- caching API data.

## Approach

### Files

| File                                                                             | Holds                                                                                                                                                                                         |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/platform/tenant.entity.ts`                                         | `Tenant` entity: table `tenants`, `tenant_id uuid` PK, `name text NOT NULL`                                                                                                                   |
| `apps/api/src/db/migrations/<ts>-CreateTenants.ts`                               | Generated                                                                                                                                                                                     |
| `apps/api/src/db/migrations/<ts>-SeedPhase1Tenant.ts`                            | Hand-written: `00000000-0000-4000-8000-000000000001` → `Kalinaw Bank` (fictional, from the prototype). `down` deletes it                                                                      |
| `apps/api/src/platform/platform.module.ts`                                       | Registers `Tenant`                                                                                                                                                                            |
| `apps/api/src/platform/auth.controller.ts`                                       | `StaffProfileDto.tenantName`; `MeController` reads the tenant with `findOneByOrFail({ tenantId: staff.tenantId })`                                                                            |
| `apps/api/test/platform-staff-identity.e2e-spec.ts`                              | Updated "Profile is returned"; new "Another tenant's user gets their own tenant name" (inserts a `tenants` row for the random tenant and removes it in `afterEach`)                           |
| `apps/api/openapi.json`                                                          | Regenerated                                                                                                                                                                                   |
| `apps/staff/proxy.ts`                                                            | Redirects to `/sign-in` when the `wb_session` cookie is absent. Matcher excludes `/sign-in`, `/_next/*` and `favicon.ico`                                                                     |
| `apps/staff/lib/api.ts`                                                          | `createClient<paths>({ baseUrl: process.env.API_URL })` from `openapi-fetch`, plus `authed()`, which returns the client with `Authorization: Bearer <cookie>`                                 |
| `apps/staff/lib/session.ts`                                                      | Cookie name and options; `getMe()` calls `/v1/me` and on 401 does `redirect('/sign-in')`; `signIn` and `signOut` Server Actions                                                               |
| `apps/staff/lib/nav.ts`                                                          | `NAV` copied from the prototype without Phase 2 items; `LANDING` role → route; `landingFor(roles)`, `navFor(roles)`, `findRoute(route)`                                                       |
| `apps/staff/app/sign-in/page.tsx`                                                | Persona list. Each persona is a form button that posts `username` to `signIn`                                                                                                                 |
| `apps/staff/app/(shell)/layout.tsx`                                              | Sidebar and top bar. The session-dependent parts sit inside `<Suspense>`                                                                                                                      |
| `apps/staff/app/(shell)/page.tsx`                                                | `/` → `redirect(landingFor(me.roles))`                                                                                                                                                        |
| `apps/staff/app/(shell)/[route]/page.tsx`                                        | Unknown → `notFound()`; not allowed → `redirect(landing)`; otherwise the page header plus "Not in this release"                                                                               |
| `apps/staff/app/(shell)/not-found.tsx`                                           | "Not found", with a link to the landing page                                                                                                                                                  |
| `apps/staff/components/`                                                         | `icon.tsx` (prototype `IP` paths for `RICON` routes plus `out`), `nav-links.tsx` and `breadcrumb.tsx` (client components: `usePathname` for the active item and the crumb), `page-header.tsx` |
| `apps/staff/app/globals.css`                                                     | `@theme` tokens and the shell's base styles                                                                                                                                                   |
| `apps/staff/app/layout.tsx`                                                      | `next/font/google` (Manrope, Bricolage Grotesque, JetBrains Mono) as CSS variables on `<html>`                                                                                                |
| `apps/staff/playwright.config.ts`, `apps/staff/e2e/platform-staff-shell.spec.ts` | Playwright config and one test per shell Scenario                                                                                                                                             |
| `apps/staff/app/page.tsx`                                                        | Deleted. `(shell)/page.tsx` now owns `/`                                                                                                                                                      |

### Session and auth flow

- **Cookie.** `wb_session` holds #7's opaque token.
  - Flags: httpOnly, `SameSite=Lax`, path `/`, `Secure` when `NODE_ENV=production`.
  - `expires` = `SessionDto.expiresAt`.
  - Nothing else is stored: roles and profile come from `/me` on each request.
- **Sign-in** is a Server Action. It posts the username, sets the cookie and redirects to `landingFor(roles)` using the roles in the sign-in response. API errors (403 when simulated identity is off, 401 for an unknown user) are shown on the sign-in page.
  - If the persona list call returns 403, the page says simulated sign-in is unavailable.
- **Proxy.** No cookie → redirect to `/sign-in`. This is the cheap optimistic check the Next docs recommend.
- **Shell layout.** The real check is `getMe()` (`/v1/me`) inside `<Suspense>`. A 401 (expired or revoked token) leads to `redirect('/sign-in')`.
  - A render can't delete the stale cookie. The proxy then still lets `/sign-in` through, and the next sign-in overwrites the cookie, so there is no loop.
  - `getMe()` uses React `cache()` so the layout and the page share one call per request.
- **Sign out** is a Server Action. It calls `DELETE /v1/auth/sessions/current`, ignoring errors so a dead token still signs out, deletes the cookie and redirects to `/sign-in`.

### Navigation and routes

- **NAV** is copied from the prototype. Items with the Phase 2 flag (`agency`) are dropped.
- An item is shown when `item.roles` includes any of the user's roles. A group with no visible items is hidden. Group order and item order follow the prototype.
- **`LANDING`**: `branch` and `officer` → `queues`; `approver` → `approvals`; `ops` and `opssup` → `booking`; `collections` → `collector`; `risk` → `dash-decision`; `compliance` → `audit`; `admin` → `products`.
  - `landingFor(roles)` returns the landing of the first role in the API's order. For opssup, `['ops','opssup']` gives `booking`, which equals `USERS.opssup.land`.
- **URLs** are the prototype route keys at the top level (`/queues`, `/dash-decision`, …).
  - `[route]` accepts only `NAV` keys.
  - A future static `app/(shell)/apps/page.tsx` takes precedence over `[route]`. It must do its own role check, using the shared `navFor`/`findRoute` from `lib/nav.ts`.
- **Disallowed route** → `redirect(landingFor(roles))`, as in the prototype's `allowed()`. **Unknown route** → `notFound()`, rendered inside the shell. Addresses with two or more segments reach `[route]/[...rest]/page.tsx`, which also calls `notFound()`; a later static route still wins over it.

### Shell contents

**Kept from the prototype `render()`:**

- sidebar: brand mark with "Lending Ops / Whitebank Lending", nav groups with icons, the user block (initials, name, title, sign-out button);
- top bar: breadcrumb (group / label), tenant block (initials square plus `tenantName`), user chip (initials and title, static);
- compliance: the "Read-only access" banner.

Tenant initials are the first letters of the first two words of `tenantName`, so there is no logo asset.

**Dropped:** search, notifications, the role switcher, the simulation button, the `PROD` env badge, count badges, "View only" tags, the mobile menu toggle, and the "Prototype · sample data only" sidefoot.

### Tokens and styling

- The prototype's `:root` variables (ink, slate, paper, lav, gold, green, red, blue, semantic aliases, radii, shadows), with the "Retail Back Office" overrides applied, go into `@theme` in `globals.css`:
  - colours as `--color-*`, so Tailwind generates `bg-ink-800` and similar;
  - radii as `--radius-*`, shadows as `--shadow-*`;
  - fonts as `--font-sans` (Manrope), `--font-display` (Bricolage Grotesque) and `--font-mono` (JetBrains Mono), fed by the `next/font` variables.
- The shell is styled with Tailwind utilities on these tokens. There is no copy of the prototype's class CSS.
- Light only.

### API client

- `openapi-fetch` `createClient<paths>()`. `lib/api.ts` is imported only by server code (Server Components and Actions), so the token and `API_URL` never reach the browser.
- No `server-only` package: `cookies()` already fails outside the server.

### Tests (Playwright)

- **Config.** `apps/staff/playwright.config.ts` runs Chromium only, serially (`workers: 1`), with tests in `e2e/`.
- **Two `webServer` entries:**
  - **api:** `pnpm --filter @whitebank-lending/api exec typeorm -d dist/db/data-source.js migration:run && pnpm --filter @whitebank-lending/api start`, with `IDENTITY_MODE=simulated` and `PORT=<api>`.
  - **staff:** `pnpm dev --port <staff>`, with `API_URL=http://localhost:<api>`.
- **Ports.** It reads `.env.wt` from the repo root when that file exists (`process.loadEnvFile`) and uses `STAFF_PORT+5` and `API_PORT+5`. Otherwise it uses 3005 and 3006. That way it never collides with a running dev server or with another worktree's tests.
- **Database.** The API's own `.env` or the CI env picks it: the worktree database locally, the service container in CI.
- **turbo.json.** `@whitebank-lending/staff#test` depends on `@whitebank-lending/api#build` (the test server runs the built api and its migrations from `dist/`, so it never rebuilds while turbo builds) and `@whitebank-lending/api#test`, as well as `^build`. Both use the one Postgres, and this serialises their migration runs.
- **CI.** `.github/workflows/ci.yml` adds `pnpm --filter @whitebank-lending/staff exec playwright install --with-deps chromium` before turbo.
- **Scenario tests.** Each Scenario in `platform-staff-shell` gets one test named exactly after it.
  - "Visitor with a revoked session" signs in, reads `wb_session` from the browser context, and revokes it with `DELETE /v1/auth/sessions/current` against the api port.
  - "Sign out" reads the cookie before signing out, then checks that `GET /v1/me` returns 401.
- The two `platform-staff-identity` Scenarios are Jest e2e tests in the existing file.

## Decisions

From the #8 grill, 28 Nov 2026.

- **Plan against #7 as merged.** Build follows directly. The contract is on `main`.
- **Tenant name from a new `tenants` table, returned by `/me`.** ADR-0002 R2 forbids hard-coding the bank's name, and #7 left the gap open. One table, one join and one call per page. A later tenant-settings issue extends the table.
- **Tenant isolation is proven at the API (`/me` Scenario), not in the browser.** The shell prints `tenantName` exactly as `/me` returns it. A browser test for another tenant would need a database client in the staff package, which is a new dependency, only to re-check the same API.
- **Persona list from `GET /v1/auth/simulated-users`.** One source: #7's seed.
- **Sign out revokes server-side, then clears the cookie.** A copied token otherwise stays valid for up to 8 hours.
- **Show a nav item when any of the user's roles is in its list.** opssup holds `ops`, which matches the prototype's `base`.
- **Cookie `wb_session`** as described under Session and auth flow above. Sign-in and sign-out are Server Actions.
- **Proxy redirect when the cookie is absent; layout redirect on 401. No `?next=` return path.** Users always land on their role's page.
- **Flat URLs that equal the prototype route keys.** `/` redirects to the landing page.
- **A role → landing map in the staff app; the first role wins.** Landing pages are UI logic (#7's decision).
- **Disallowed route → landing page; unknown route → styled not-found.** Matches the prototype's `allowed()` and `SCREENS.notfound`.
- **One dynamic `[route]` page for every unbuilt screen.** Later issues add static routes that win over it.
- **The shell keeps** the brand, the role-filtered nav, the user block with sign out, the breadcrumb, the tenant name, the user chip and the compliance read-only banner. Everything else in the prototype shell is dropped (see Shell contents).
- **Nav icons copied from the prototype's inline SVG paths.** No icon library.
- **Tokens in a Tailwind 4 `@theme`, fonts through `next/font/google`.** No new dependency; light only.
- **`openapi-fetch` for the API client.** Typed paths, params, bodies and errors over the generated types we already have.
- **Playwright (`@playwright/test`), Chromium only, `apps/staff/e2e/`.** It is the UI test runner for every later UI Scenario. `docs/setup-decisions.md` R3 #3 is updated.
- **Capability `platform-staff-shell` (new) plus a MODIFIED `platform-staff-identity` profile requirement.**
- **Localisation is out of scope.** `LND-PLT-003` stays partial.

## Rejected

- **Committing the `apps/staff/AGENTS.md` that `next dev` writes when run by an agent:** generated, and the bundled docs it points to are already reachable; it is gitignored.

- **Wait for #7 before planning:** not needed, because #7 merged during the grill.
- **`GET /v1/tenant` as a separate endpoint:** a second call on every page for one string.
- **No tenant name yet:** drops a scope item the issue names.
- **Tenant name from a staff env var:** that is deployment config, not tenant configuration (ADR-0002 R2), and it breaks with several tenants.
- **Hard-coded persona list in the staff app:** it would drift from the seed.
- **Cookie-only sign out:** leaves the token usable.
- **`?next=` return-to path:** no consumer needs it, and it is an open-redirect surface.
- **403 page for a disallowed route:** the prototype redirects to the landing page, and a 403 page would mean another screen to design.
- **Per-role layouts or route groups:** the nav is data; one layout filters it.
- **`lucide-react` or another icon library:** a new dependency, and its icons would differ from the prototype's.
- **shadcn now:** no shell component needs it. The first form issue adds it.
- **Hand-written fetch wrapper:** it would re-create `openapi-fetch`'s generic path and parameter typing, which is harder to keep right.
- **Vitest + Testing Library for the shell:** they cannot exercise the proxy, cookies, Server Actions or redirects, which is what this change does.
- **Deleting the stale cookie on 401 through a GET route handler:** it adds a GET with a side effect. The stale cookie is harmless and the next sign-in replaces it.
- **A foreign key `staff_users.tenant_id → tenants`:** every existing test fixture that inserts users for a random tenant would need a tenant row first. Tenant administration will add it.

## Risks / Trade-offs

- [A staff user whose tenant has no `tenants` row gets 500 on `/me`] → The seed covers the only Phase 1 tenant, and tests insert their own row. Add the FK once tenant administration exists.
- [UI role filtering is not security] → The API refuses every out-of-role call (ADR-0006 R3). The UI only hides.
- [Playwright adds roughly a minute to CI (browser install and two servers)] → Chromium only. turbo `--affected` skips the staff tests when nothing under `apps/staff` changes, though the browser install still runs.
- [The staff tests depend on the api tests in turbo] → They share one database. The serialisation is intended.
- [`next dev` in the tests compiles each route on first hit] → Generous `webServer` timeout. Switch to `next build && next start` if it becomes slow.
- [`next/font/google` downloads fonts at build time] → CI has network access. Fonts are self-hosted at runtime.

## Migration Plan

Deploy runs `CreateTenants` and `SeedPhase1Tenant`. The `/me` change is additive. The staff app needs `API_URL`, which is unchanged. Rollback: revert both migrations (`down` drops the row, then the table) and redeploy the previous build.
