# Proposal

## Why

Wave 1 flows F1 (auto-approved personal loan) and F6 (auto-decline) pass work between modules, from intake to decisioning to offers, documents and booking. ADR-0001 R2 says modules talk only through exported services and published events, but there is no event mechanism yet, and only code review enforces R2. This change is issue #6 (foundation 2 of 5). It gives every later Wave 1 issue one typed event bus and one F1/F6 event list, and makes lint reject imports that cross a module boundary. It delivers the module-seam part of `LND-NFR-016` and the subscriber-isolation part of `LND-NFR-005`.

## What Changes

- **Event bus** (`apps/api/src/common/events.ts`): a typed, in-process bus built on `node:events`, provided by one global Nest module that `AppModule` imports.
  - Every event has an envelope with an id, name, tenant, time it occurred, and payload.
  - `publish()` returns at once with the event id. Subscribers run afterwards, each one isolated from the others.
  - A failed subscriber is logged with the event id, event name, subscriber name and error name. The payload and the error message are never logged.
- **F1/F6 event list**, defined once with typed payloads:
  - `ApplicationSubmitted`
  - `ScreeningMatchFound`
  - `DecisionMade`
  - `OfferAccepted`
  - `AgreementSigned`
  - `BookingSubmitted`
  - `LoanBooked`

  Once this merges, payload changes are additions only, and the proposal that makes one names it.

- **Module boundary lint**: `eslint-plugin-boundaries` applied to `apps/api/src`.
  - A module may import `src/common/**`, its own files, and another module's `index.ts`.
  - `common` may import only `common`.
  - The app files (`src/*.ts` and `src/db/**`) may import `common` and any module's `index.ts`.
  - `apps/api/test/**` is exempt.
- `apps/api/src/platform/index.ts` becomes platform's public surface, and `app.module.ts` imports from it.
- **ADR-0001 amended.** Its Consequences now say lint enforces R2 and `src/common` is shared. **ADR-0005 added:** in-process, at-most-once delivery; publishers publish after their transaction commits; personal data is allowed in payloads but never logged; payloads change by addition only; an outbox is the upgrade path.
- **AGENTS.md:** the `src/common` row allows the one global events module.

## Capabilities

### New Capabilities

- `platform-domain-events`: delivery of domain events between modules, isolation of subscriber failures, and lint enforcement of module boundaries.

### Modified Capabilities

None.

## Impact

- **Nest modules:**
  - `common` gains `EventsModule`, the global bus provider.
  - `platform` gains `index.ts`.
  - `app.module.ts` imports `EventsModule` and imports `PlatformModule` through `index.ts`.
  - No feature module publishes or subscribes yet. Intake, decisioning, documents and booking start doing so in their Wave 1 issues.
- **API contract:** no route changes; `openapi.json` is unchanged.
- **Database:** none.
- **Dependencies:** adds the dev dependency `eslint-plugin-boundaries`. No installed lint plugin checks architectural import rules between folders. `eslint-plugin-import`'s `no-restricted-paths` is only transitive (through `eslint-config-next`) and would need one zone per module pair. The plugin bundles `eslint-import-resolver-node`, which resolves `.ts` files once configured, so no separate resolver is added. No runtime dependency: the bus uses `node:events`.
- **Tenancy:** every event carries the publisher's tenant id. The bus delivers to subscribers without filtering by tenant, and subscribers filter on `tenantId`.

## Out of scope

- An outbox, persisted events, retries, replay or a broker that crosses processes (ADR-0005 names the outbox as the upgrade path).
- Recovering an application stalled because an event was lost after commit. `LND-NFR-005` stays partial until that exists.
- Any real publisher or subscriber. Each Wave 1 issue wires its own.
- Lint rules for `apps/staff` and `apps/api/test`.
