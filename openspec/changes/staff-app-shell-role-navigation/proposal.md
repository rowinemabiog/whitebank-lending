# Proposal: staff app shell with role-filtered navigation

## Why

Issue #8 (foundation 4 of 5). #7 gave the API sign-in, sessions and `/me`, but the staff app is still a single health-check page. Every Wave 1 screen (#15, #19, #21, #22, #23, #25) needs the same sign-in, look and role navigation first. With this shell in place, each of those issues only adds a page. It delivers the staff-app half of `LND-PLT-001` (role templates: landing page and navigation groups per role, PRD 4.1) and the first part of `LND-PLT-003` (tenant branding: the tenant's name in the shell, and the WhiteBank design tokens).

## What Changes

- **Sign-in page** (`/sign-in`) lists the simulated personas from `GET /v1/auth/simulated-users`. Picking one signs in through `POST /v1/auth/sessions` and keeps the token in an httpOnly cookie. Visitors without a session are sent to sign-in.
- **Shell** copied from the prototype:
  - dark sidebar with the brand, the `NAV` groups filtered by the user's roles, and the user block with sign out;
  - top bar with breadcrumb, tenant name and user chip;
  - the "Read-only access" banner for compliance.
- **Landing page per role** (prototype `USERS.land`). `/` and sign-in go there. A route outside the user's navigation also goes there.
- **"Not in this release" page** for every `NAV` route that has no screen yet. An unknown route shows a "Not found" page.
- **Sign out** revokes the token (`DELETE /v1/auth/sessions/current`), clears the cookie and returns to sign-in.
- **Design tokens.** The prototype's `:root` variables become the Tailwind 4 theme in `globals.css`, with the prototype fonts loaded through `next/font`.
- **Typed API client** `lib/api.ts` over the generated `lib/api-types.ts`.
- **Tenant name.** A new `tenants` table (`tenant_id`, `name`) is seeded with the fictional Phase 1 tenant "Kalinaw Bank", and `GET /v1/me` also returns `tenantName`. This is additive, not breaking.
- **UI e2e tests** with Playwright in `apps/staff/e2e/`, run by `pnpm test` (turbo) and in CI.
- The existing health-check home page is replaced; `/` now redirects to the landing page.

## Capabilities

### New Capabilities

- `platform-staff-shell`: how a staff user signs in to the staff app, lands, and moves through the navigation their roles allow; what the shell shows (tenant, user, read-only notice); and what unbuilt or unknown routes show.

### Modified Capabilities

- `platform-staff-identity`: the current staff profile also returns the signed-in user's tenant name, and never another tenant's.

## Impact

- **Nest module `platform`:** new `Tenant` entity and two migrations (create, seed). `MeController` adds `tenantName`. No other module changes.
- **API contract:** `StaffProfileDto.tenantName` is added. `apps/api/openapi.json` is regenerated.
- **Staff app:**
  - `proxy.ts`
  - `app/sign-in/`, `app/(shell)/` (layout, `/` redirect, `[route]` page, not-found)
  - `lib/api.ts`, `lib/session.ts`, `lib/nav.ts`
  - `components/` (shell parts, icons)
  - `globals.css`, `playwright.config.ts`, `e2e/`
- **CI:** `.github/workflows/ci.yml` installs Playwright's Chromium. `turbo.json` runs the staff tests after the api tests, which share the Postgres service.
- **Docs:**
  - `docs/setup-decisions.md`: Round 3 #3 names Playwright for staff e2e, and the deferred Playwright row is removed.
  - AGENTS.md "Where to edit" gains the staff e2e test location.
  - README "Run locally" gains the one-time Playwright Chromium install.
  - `.gitignore` gains Playwright's output folders.
- **New dependencies (staff only):**
  - `openapi-fetch` (runtime). It types every path, parameter, body and error from the `openapi-typescript` output we already generate. The existing tools only generate the types; there is no client. It is about 6 KB, by the same author, with one tiny dependency (`openapi-typescript-helpers`). A hand-written wrapper would have to reimplement the same generic path and parameter types.
  - `@playwright/test` (dev). Nothing installed drives a browser. The issue's acceptance criteria (redirects, cookie, navigation per role) are browser behavior, and every later UI Scenario (#15, #19, #21, #22, #23, #25) needs the same runner. Vitest and Testing Library (setup decisions R3 #3) cannot test the proxy, cookies or Server Actions. They are not added here.
- **Out of scope:**
  - global search, notifications, the role switcher, count badges, "View only" tags;
  - the simulation button, the environment badge, the mobile menu collapse;
  - Phase 2 items (Agency assignment, platform operator);
  - feature-flag hiding (`LND-PLT-006`);
  - real screens;
  - localisation (the language, currency and date-format part of `LND-PLT-003`);
  - tenant logo assets;
  - SSO and MFA (ADR-0006).
