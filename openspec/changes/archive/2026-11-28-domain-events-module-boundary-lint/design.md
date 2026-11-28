# Design

## Context

`apps/api` has two feature modules, `platform` and `integration-hub`, and a shared `src/common/` that holds `money.ts`. `integration-hub/index.ts` is already a public surface. `platform` has none: `app.module.ts` imports `./platform/platform.module`, and `test/platform-business-days.e2e-spec.ts` imports `platform/holiday.entity` to seed holidays. The root `eslint.config.mjs` is a flat config shared by both apps, and `apps/api` runs `eslint .` against it. Nothing publishes or subscribes to anything yet. Requirements are in `specs/platform-domain-events/spec.md`. Every decision below was settled in the #6 grill.

## Goals / Non-Goals

**Goals:**

- Later Wave 1 issues get one bus and one event list to copy, and invent no messaging of their own.
- A deep import across modules fails CI, so ADR-0001 R2 no longer depends on a reviewer noticing.

**Non-Goals:**

- Durable delivery. See ADR-0005 and the Rejected section.
- Wiring any real publisher or subscriber.

## Decisions

### Files

| File                                               | Holds                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/common/events.ts`                    | `DomainEvents` (name → payload map), payload types, `DomainEvent<N>` envelope, `EventBus`, `@Global() EventsModule` |
| `apps/api/src/common/events.spec.ts`               | Unit tests for the parts of the bus no Scenario reaches (listeners removed on shutdown)                             |
| `apps/api/src/platform/index.ts`                   | Platform's public surface: `PlatformModule`, `BusinessDaysService`                                                  |
| `apps/api/src/app.module.ts`                       | Imports `EventsModule`, and imports `PlatformModule` from `./platform`                                              |
| `eslint.config.mjs`                                | The `boundaries` block for `apps/api/src/**`                                                                        |
| `apps/api/test/platform-domain-events.e2e-spec.ts` | One test per Scenario                                                                                               |
| `docs/adr/0001-modular-monolith.md`                | Consequences amended                                                                                                |
| `docs/adr/0005-domain-events.md`                   | New ADR                                                                                                             |
| `AGENTS.md`                                        | The `src/common` row allows the one global events module                                                            |

### Envelope

```ts
interface DomainEvent<N extends keyof DomainEvents> {
  id: string; // crypto.randomUUID()
  name: N;
  tenantId: string;
  occurredAt: Date;
  payload: DomainEvents[N];
}
```

Every event carries `tenantId` (ADR-0002). The bus does not filter by tenant; subscribers do.

### Payloads

Every payload has `applicationId: string`. Money is `Decimal` from `common/money`. Dates are `YYYY-MM-DD` strings. Every field is `readonly`.

| Event                  | Fields besides `applicationId`                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ApplicationSubmitted` | `productCode`, `productVersion: number`, `amount`, `tenorMonths: number`, `declaredMonthlyIncome`, `applicantReference`, `displayName`, `birthDate`, `channel: 'mobile' \| 'web' \| 'branch' \| 'email_file'` |
| `ScreeningMatchFound`  | `screeningResultId`, `listType: 'sanctions' \| 'pep' \| 'watchlist'`                                                                                                                                          |
| `DecisionMade`         | `decisionRecordId`, `outcome: 'approved' \| 'referred' \| 'declined'`, `grade: string \| null`, `recommendedTerms: LoanTerms \| null`, `reasonCodes: readonly string[]` (borrower-safe codes only)            |
| `OfferAccepted`        | `offerId`, `acceptedTerms: LoanTerms`                                                                                                                                                                         |
| `AgreementSigned`      | `agreementId`                                                                                                                                                                                                 |
| `BookingSubmitted`     | `bookingId`                                                                                                                                                                                                   |
| `LoanBooked`           | `bookingId`, `coreLoanReference`                                                                                                                                                                              |

`LoanTerms` is `{ amount: Decimal; tenorMonths: number; annualRate: Decimal }`. `'referred'` is included now so F2 does not have to change the union later. Once this merges, payloads change by addition only, and the proposal that adds a field names it (ADR-0005).

### Bus API

```ts
@Injectable()
class EventBus implements OnModuleDestroy {
  publish<N extends keyof DomainEvents>(
    name: N,
    tenantId: string,
    payload: DomainEvents[N],
  ): string;
  on<N extends keyof DomainEvents>(
    name: N,
    subscriber: string,
    handler: (e: DomainEvent<N>) => unknown,
  ): void;
}
```

- **Built on `node:events`.** An `EventEmitter` holds the listeners. `on()` registers a wrapper, and `publish()` calls `emit` inside `setImmediate`.
- **Publishing returns immediately.** `publish()` builds the envelope, schedules delivery with `setImmediate`, and returns `id` synchronously. The publisher never awaits a subscriber, so a slow or failing subscriber cannot change the HTTP response.
- **Each subscriber is isolated.** The wrapper runs `Promise.resolve().then(() => handler(e)).catch(log)`, so a synchronous throw and a rejection are handled the same way. Subscribers start in registration order and run concurrently.
- **Failure log.** Nest `Logger('EventBus').error()` with `event <id> <name> failed in <subscriber>: <error.name>`. Neither `error.message` nor the payload is logged, because a message can contain personal data and lint cannot prevent that.
- **Subscribers** call `bus.on()` from their own `onModuleInit`. `subscriber` is a stable label used only in logs, e.g. `decisioning.screening`.
- **Shutdown.** `onModuleDestroy` calls `removeAllListeners()`, so a closed test app leaves no listeners behind.
- **Publish after commit.** Publishers call `publish()` after `dataSource.transaction(...)` resolves. This is a convention, written in ADR-0005 and checked in review. Nothing enforces it at runtime.

### `EventsModule` lives in `common`

`@Global() @Module({ providers: [EventBus], exports: [EventBus] })`. `AppModule` imports it once. It is the only Nest module in `common`, and AGENTS.md says so. Making it global means no feature module has to import it, and the lint rule allows `common` from everywhere anyway.

### Boundary lint

This block is added to the root `eslint.config.mjs`. It covers only `apps/api/src/**/*.ts`.

- **Elements:**
  - `common` is `apps/api/src/common/**`.
  - `module` is `apps/api/src/*/**`, excluding `common` and `db`, with the folder name captured as `name`.
  - `app` is `apps/api/src/*.ts` plus `apps/api/src/db/**`.
- **`boundaries/dependencies`, default `disallow`:**
  - `module` → its own `module` (same captured `name`), `common`, or another `module`'s `index.ts` only.
  - `common` → `common`.
  - `app` → `common`, any `module`'s `index.ts`, and other `app` files.
- **Resolver:** `import/resolver: { node: { extensions: ['.ts', '.js'] } }`. The plugin bundles `eslint-import-resolver-node`, so no separate resolver is added. Exact policy syntax follows the plugin's v7 docs (jsboundaries.dev) at implementation time.
- **`apps/api/test/**` is not covered.** Tests seed through entities on purpose.
- **Migrations and imports:** migrations import only `typeorm`, and `data-source.ts` finds entities with a glob rather than imports, so neither breaks the rule.

### Tests

`test/platform-domain-events.e2e-spec.ts` follows the convention for capabilities without an HTTP endpoint (openspec/config.yaml):

- **Modules under test.** The file defines a test-only `PublisherModule`, whose controller has `POST /test-events` that publishes `ApplicationSubmitted` and returns 201 `{ id }`, and two subscriber modules (`SubscriberModule`, `SecondSubscriberModule`). All are compiled alongside `AppModule`.
- **Waiting for delivery.** Each subscriber resolves a promise that the test awaits.
- **Logging.** The log Scenario spies on every `Logger.prototype` level and on `process.stdout`/`process.stderr` writes.
- **Lint Scenarios.** The three lint Scenarios run the ESLint CLI in a child process (`eslint --format json --stdin --stdin-filename <path>`), with a virtual path inside the module the Scenario names. A child process because Jest cannot load the ESM `eslint.config.mjs` in-process (ESLint's Node API needs `--experimental-vm-modules` there). Each asserts on the `boundaries/dependencies` messages. Nothing is written to disk.
- **Payloads.** All payload data is synthetic (`Synthetic Applicant One`, `1990-01-01`).

## Decisions from the grill

1. Delivery is in-process and at most once. ADR-0005 names the outbox as the upgrade path. A crash after commit can stall an application in Submitted but cannot lose it. **Why:** issue scope; an outbox needs a table, a poller and idempotent subscribers before any subscriber exists.
2. Personal data is allowed in payloads because events never leave the process. The bus never logs or stores a payload. **Why:** reference-only payloads would make decisioning call intake back for the name and birth date, which is more coupling for no privacy gain.
3. A failure log has the event id, event name, subscriber name and `error.name`, but not `error.message`. **Why:** messages can contain personal data. The cost is harder debugging.
4. Payloads change by addition only, and the proposal that adds a field names it. **Why:** subscribers in other modules break silently on a rename.
5. The envelope is `{ id, name, tenantId, occurredAt, payload }`. **Why:** ADR-0002; `id` is the correlation key in logs.
6. `publish()` is synchronous and returns the id. Subscribers start on `setImmediate`, run concurrently, and are each isolated. Publish-after-commit is a convention. **Why:** the acceptance criteria require that a subscriber cannot touch the HTTP response.
7. `EventBus` and a `@Global() EventsModule` live in `common/events.ts`. **Why:** one singleton per app instance; a module-level singleton would carry listeners over from one test app to the next.
8. The payload fields are as in the table above, and `DecisionMade.outcome` includes `'referred'`. **Why:** these are the minimum each F1/F6 hand-off needs.
9. Lint elements are `common`, `module` and `app`, and `test/` is exempt. `platform/index.ts` is added. Only `eslint-plugin-boundaries` is added, using its bundled node resolver. **Why:** the issue names this plugin, and tests seed through entities.
10. A test-only publisher module and subscriber module live in the e2e file, and the lint Scenarios run the ESLint CLI on stdin. **Why:** no real publisher or subscriber exists yet.
11. The bus does not filter by tenant. A Scenario proves each event keeps its publisher's tenant. **Why:** the openspec tenant rule, and subscribers own tenant scoping.
12. There is one capability, `platform-domain-events`, with three requirements. **Why:** the lint exists to protect the same seams the events cross.

## Rejected

- **Outbox now.** It needs a table, a poller, idempotent subscribers and retries before anyone subscribes. ADR-0005 keeps it as the upgrade path.
- **Reference-only payloads.** These make subscribers call the publisher back through exported services. That adds coupling and gives no privacy gain while events stay in-process.
- **Logging `error.message`.** It may contain personal data (PRD 9.5, Data Privacy Act).
- **`@nestjs/event-emitter`.** It is a new runtime dependency for what `node:events` and about 40 lines already do. It also awaits listeners only when asked, and isolating each listener would still need a wrapper.
- **A module-level singleton bus.** Listeners leak across the `AppModule` instances each e2e test boots.
- **Awaiting subscribers in `publish()`.** A slow subscriber would delay the HTTP response, and a failing one would need to be caught by the publisher.
- **`eslint-plugin-import` `no-restricted-paths`.** It is only a transitive dependency, and it needs one zone per module pair, which grows quadratically with the 15 modules.
- **Running the lint on `apps/api/test/**`.** Tests seed through entities on purpose.
- **A separate `platform-module-boundaries` capability.** It would be a second spec folder for the same seam.

## Risks / Trade-offs

- [A crash between commit and delivery loses the event, and the application stalls] → Accepted for Wave 1 (ADR-0005). Recovery needs an outbox or a sweeper, which is a later issue. `LND-NFR-005` is partial.
- [Subscribers run on the next tick, so a test that does not await delivery is flaky] → Tests await a promise that the subscriber resolves.
- [A publisher calls `publish()` inside a transaction that later rolls back] → ADR-0005 rule and code review.
- [The plugin's policy syntax changed in v6 and v7] → Pin `eslint-plugin-boundaries@^7.4.5` and follow its current docs. The lint Scenarios prove the policy works.
- [A failure log without the error message is harder to debug] → The event id correlates with the subscriber's own logs.

## Migration Plan

There is no data or API change. Rolling back means reverting the commit.
