# ADR-0001: Modular monolith

Status: Accepted (2026-11-28)

## Context

Phase 1 serves one bank from one dedicated deployment (PRD 13, 14). `LND-NFR-016` still wants modules such as collections and collateral to be sellable and deployable on their own later. Microservices now would add network, deployment and consistency costs before any buyer needs a split.

## Decision

- R1: `apps/api` is one NestJS application with one Nest module per PRD module, named after it in kebab case (`intake`, `decisioning`, `collections`, …), under `apps/api/src/<module>/`. A module is created by the first change that needs it.
- R2: A module never imports another module's entities, repositories or internal files. It uses only what the other module exports from its Nest module (services) or the events it publishes.

## Consequences

One build, one deploy, one database, simple transactions. Splitting a module into its own service later stays possible because R2 keeps the seams clean.

- `eslint-plugin-boundaries` enforces R2 on `apps/api/src` (`eslint.config.mjs`). A module may import its own files, `src/common`, and another module's `index.ts`, which is its public surface: the Nest module and exported services. `src/common` imports no module. `apps/api/test` is exempt, because tests seed through entities.
- `src/common` is shared code any module may import: plain helpers such as money, plus the one global `EventsModule`.
- Modules hand off work through the domain events in `src/common/events.ts` (ADR-0005).
