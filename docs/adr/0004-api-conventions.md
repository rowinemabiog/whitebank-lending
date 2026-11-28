# ADR-0004: API conventions

Status: Accepted (2026-11-28)

## Context

The lending API is consumed by the staff app, the WhiteBank mobile and web apps, and client systems (PRD 9.4): it must be versioned with at least 12 months' deprecation and documented with OpenAPI.

## Decision

- R1: URI versioning: every route is under `/v<n>/` (Nest `VersioningType.URI`, default `1`). Breaking changes go to a new version; the old one stays for at least 12 months.
- R2: Every error response is RFC 9457 problem details (`application/problem+json`), produced only by the global `ProblemDetailsFilter`. Validation errors list messages in `errors`.
- R3: Request DTOs validate with class-validator (global `ValidationPipe`, whitelist on). Every endpoint and DTO is documented with explicit `@nestjs/swagger` decorators. `apps/api/openapi.json` is committed, kept current by the e2e test, and is the contract the staff app generates types from. Swagger UI is served at `/docs` outside production.

## Consequences

Clients get one error shape and a stable, reviewable contract; API changes show up as `openapi.json` diffs in PRs.
