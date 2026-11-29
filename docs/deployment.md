# Deployment (challenge demo environment)

The api, the staff app and Postgres run on [Render](https://render.com), defined by [`render.yaml`](../render.yaml) (a Render Blueprint). Testers use the public staff URL with no local setup. The environment holds synthetic data only (PRD 9.5).

## Why Render

The challenge asks for the dev environment it provides. That environment was not available or documented in time for the 1 Dec 2026 deadline. Render deploys from a Blueprint checked into this repo, with no Docker and no ops work, so the setup is reviewable and reproducible.

## Services

All three run in the `singapore` region.

| Service                   | Type                       | Plan                            | URL                                                              |
| ------------------------- | -------------------------- | ------------------------------- | ---------------------------------------------------------------- |
| `whitebank-lending-api`   | Node web service           | `starter` ($7/month, always on) | `https://whitebank-lending-api.onrender.com`, Swagger at `/docs` |
| `whitebank-lending-staff` | Node web service (Next.js) | `starter` ($7/month, always on) | `https://whitebank-lending-staff.onrender.com`                   |
| `whitebank-lending-db`    | Render Postgres 17         | `free` (1 GB, no backups)       | private; external URL in the Render dashboard                    |

Render adds a suffix to an `onrender.com` hostname that is already taken; the dashboard shows the real URLs. Both web services are public and on HTTPS, which the staff session cookie needs (`secure` when the staff app runs with `NODE_ENV=production`). Neither has basic auth.

The web services are paid because free Render web services sleep after 15 minutes idle (about a minute to wake, twice when staff wakes the api), cannot run a pre-deploy command and cannot receive private network traffic. The free database expires 30 days after creation, then has a 14-day grace period to upgrade before Render deletes it. Created around 29 Nov 2026, it lasts past Demo Day (11 Dec 2026). To keep it longer, upgrade it to `basic-256mb` ($6/month plus storage) in the dashboard before it expires.

## How each service runs

Commands run from the repo root. Render reads the Node version from `.nvmrc`; pnpm comes preinstalled and follows `packageManager` in `package.json`.

- **api:** build `pnpm install --frozen-lockfile && pnpm --filter @whitebank-lending/api build`. Pre-deploy runs the migrations, then `db:seed` (`dist/db/seed.js`), before every deploy; a failure stops the deploy and the previous version keeps serving. Start `node dist/main.js`. Health check `/v1/health`.
- **staff:** build `pnpm install --frozen-lockfile && pnpm --filter @whitebank-lending/staff build`, start `next start`. Health check `/sign-in`. The staff app calls the api only from the server (`apps/staff/lib/api.ts`), so it reaches it over Render's private network: `API_URL=http://$API_HOSTPORT`, where `API_HOSTPORT` is the api's internal `host:port`.

## Environment variables

Set in `render.yaml`; no secrets are needed.

| Service | Variable                                                                                                                                                  | Value                                   | Why                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| api     | `DATABASE_URL`                                                                                                                                            | from `whitebank-lending-db` (internal)  | TypeORM connection                                                                                |
| api     | `NODE_ENV`                                                                                                                                                | `development`                           | See below. Render's default for Node is `production`, so it is set explicitly.                    |
| api     | `IDENTITY_MODE`                                                                                                                                           | `simulated`                             | Persona sign-in (ADR-0006 R1)                                                                     |
| api     | `CORE_BANKING_MODE`, `CREDIT_BUREAU_MODE`, `KYC_MODE`, `AML_MODE`, `FRAUD_MODE`, `ESIGNATURE_MODE`, `INCOME_VERIFICATION_MODE`, `STATEMENT_ANALYSIS_MODE` | `simulated`                             | No live providers outside production (`LND-IH-008`)                                               |
| api     | `THROTTLE_LIMIT`                                                                                                                                          | `1000`                                  | Every staff request reaches the api from the one staff server, so all testers share one client IP |
| api     | `CHANNEL_CLIENT_*`                                                                                                                                        | unset                                   | Channel (borrower app) routes refuse every call; the demo is staff-only                           |
| staff   | `API_HOSTPORT`                                                                                                                                            | from `whitebank-lending-api` `hostport` | Builds `API_URL` in the start command                                                             |

## Why `NODE_ENV` is not `production`

ADR-0006 R1 enables simulated persona sign-in only when `IDENTITY_MODE=simulated` and `NODE_ENV` is not `production`, and ADR-0008 R2 refuses the demo seed under `production`. This environment exists to demo the staff journeys on synthetic data, so the api runs with `NODE_ENV=development`. That also keeps Swagger at `/docs`. Real customer or staff data must never be loaded here.

## First-time setup

1. In the Render dashboard: **New → Blueprint**, connect this GitHub repo, branch `main`, and apply `render.yaml`.
2. Add a payment method when Render asks (the two `starter` web services).
3. Wait for the api's first deploy (build, then migrations and seed in the pre-deploy step), then open the staff URL. The sign-in page lists the personas.

## Redeploy

Every merge to `main` redeploys both services (`autoDeployTrigger: commit`). The api's pre-deploy step runs pending migrations and `db:seed` each time; the seed only adds what is missing, so cases testers moved on stay where they are. To redeploy without a merge: the service's **Manual Deploy → Deploy latest commit**.

## Reset the database

The seeded F1 and F2 cases can be walked once. To get them back, wipe the database and redeploy the api:

1. Dashboard → `whitebank-lending-db` → **Connect** → copy the external connection string.
2. `psql "<external connection string>" -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'`
3. Dashboard → `whitebank-lending-api` → **Manual Deploy → Deploy latest commit**. The pre-deploy step migrates and seeds the empty database.

This signs out every tester (sessions live in the database).
