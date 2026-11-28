# ADR-0002: Tenancy from day one

Status: Accepted (2026-11-28). Amended 2026-11-28 (#9): R2 clarified for provider mode.

## Context

Phase 1 runs one bank; Phase 2 adds several banks per deployment (`LND-NFR-007`, `LND-PLT-002`). Adding tenancy late means costly rework across data, security and operations (PRD 14, risks). Principle P1: configurability is the product.

## Decision

- R1: Every table has a `tenant_id` column, `NOT NULL`, and every query on tenant data filters by it.
- R2: No bank-specific code. Every bank-specific setting (policy, branding, providers, credentials, calendars) lives in tenant configuration, versioned per P1. Provider mode (simulated, sandbox, live) is deployment environment configuration (`LND-IH-008`), not tenant configuration. Per-tenant provider selection and credentials (`LND-IH-002`) are tenant configuration when built.

## Consequences

Phase 2 multi-tenancy becomes isolation hardening, not a data migration. Every migration and query carries a little extra; tests must cover that one tenant cannot see another's data.
