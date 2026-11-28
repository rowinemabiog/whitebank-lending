# ADR-0005: In-process domain events

Status: Accepted (2026-11-28)

## Context

ADR-0001 R2 lets modules talk through exported services and published events. Flows F1 and F6 hand work from intake to decisioning, offers, documents and booking, and the publisher must not wait for, or fail because of, the module that reacts. Phase 1 is one process with one database (ADR-0001). `LND-NFR-005` asks that no submitted application be lost.

## Decision

- R1: Domain events are delivered in-process, at most once, by the `EventBus` in `apps/api/src/common/events.ts`. Every event has an id, name, `tenantId`, `occurredAt` and a typed payload. The bus does not filter by tenant; subscribers do.
- R2: A publisher publishes only after its transaction commits. `publish()` returns the event id at once, and subscribers run afterwards.
- R3: Each subscriber runs in isolation. Its failure never reaches other subscribers or the publisher. The failure is logged with the event id, event name, subscriber name and error name only: never the payload or the error message.
- R4: Payloads may carry personal data, because they never leave the process. The bus never logs or stores a payload.
- R5: The event list and payloads live only in `events.ts`. After they ship, a payload changes by addition only, and the proposal that adds a field names it.

## Consequences

Publishing costs nothing and needs no table, and a broken subscriber cannot break an HTTP response. A crash after commit but before delivery loses the event: the data stays committed, but the next step never starts, so an application can stall in Submitted. `LND-NFR-005` is therefore only partly met. The upgrade path is a transactional outbox (an events table written in the publisher's transaction, plus a relay and idempotent subscribers) or a sweeper for stalled cases. Either keeps the `publish`/`on` contract. Retries, persisted events and a broker that crosses processes are out of scope until then.
