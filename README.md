# WhiteBank Lending

Loan origination, decisioning and collections platform. Product requirements: [docs/prd/whitebank-lending-prd.md](docs/prd/whitebank-lending-prd.md). Staff-app prototype: open [docs/prototype/whitebank-lending-prototype.html](docs/prototype/whitebank-lending-prototype.html) in a browser. How we work: [AGENTS.md](AGENTS.md).

Demo environment on Render: [docs/deployment.md](docs/deployment.md).

## Run locally

Requires Node 24 (`.nvmrc`) and Docker.

```sh
corepack enable
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/staff/.env.example apps/staff/.env
docker compose up -d
pnpm dev            # api :3001 (Swagger /docs), staff :3000
pnpm --filter @whitebank-lending/staff exec playwright install chromium   # once, for staff e2e
pnpm test           # needs Postgres running
```
