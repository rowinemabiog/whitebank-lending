# WhiteBank Lending

Loan origination, decisioning and collections platform. Product requirements: [docs/prd/whitebank-lending-prd.md](docs/prd/whitebank-lending-prd.md). How we work: [AGENTS.md](AGENTS.md).

## Run locally

Requires Node 24 (`.nvmrc`) and Docker.

```sh
corepack enable
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/staff/.env.example apps/staff/.env
docker compose up -d
pnpm dev            # api :3001 (Swagger /docs), staff :3000
pnpm test           # needs Postgres running
```
