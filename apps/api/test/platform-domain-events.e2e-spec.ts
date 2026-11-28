import {
  Controller,
  HttpCode,
  INestApplication,
  Injectable,
  Logger,
  Module,
  OnModuleInit,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ESLint } from 'eslint';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DomainEvent, DomainEvents, EventBus, EventName } from '../src/common/events';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { Public } from '../src/platform';

// No real publisher or subscriber exists yet: these test-only modules stand in for two lending modules.
type Subscription = {
  name: EventName;
  subscriber: string;
  handler: (e: DomainEvent<EventName>) => unknown;
  inSecondModule?: boolean;
};
let subscriptions: Subscription[] = [];
let lastPublished: DomainEvents['ApplicationSubmitted'] | undefined;

const TENANT_A = '00000000-0000-4000-8000-00000000000a';
const TENANT_B = '00000000-0000-4000-8000-00000000000b';

const submitted = (applicationId = randomUUID()): DomainEvents['ApplicationSubmitted'] => ({
  applicationId,
  productCode: 'SIM-PL',
  productVersion: 1,
  amount: money('150000.00'),
  tenorMonths: 24,
  declaredMonthlyIncome: money('85000.00'),
  applicantReference: 'SYN-APPLICANT-0001',
  displayName: 'Synthetic Applicant One',
  birthDate: '1990-01-01',
  channel: 'mobile',
});

@Public()
@Controller('test-events')
class PublisherController {
  constructor(private readonly bus: EventBus) {}

  @Post()
  @HttpCode(201)
  publish() {
    lastPublished = submitted();
    return { id: this.bus.publish('ApplicationSubmitted', TENANT_A, lastPublished) };
  }
}

@Module({ controllers: [PublisherController] })
class PublisherModule {}

const register = (bus: EventBus, inSecondModule: boolean) => {
  for (const s of subscriptions)
    if (!!s.inSecondModule === inSecondModule) bus.on(s.name, s.subscriber, s.handler);
};

@Injectable()
class Subscribers implements OnModuleInit {
  constructor(private readonly bus: EventBus) {}
  onModuleInit() {
    register(this.bus, false);
  }
}

@Module({ providers: [Subscribers] })
class SubscriberModule {}

@Injectable()
class SecondSubscribers implements OnModuleInit {
  constructor(private readonly bus: EventBus) {}
  onModuleInit() {
    register(this.bus, true);
  }
}

@Module({ providers: [SecondSubscribers] })
class SecondSubscriberModule {}

// Resolves with every event the handler receives once it has received `count` of them.
const collect = (count = 1) => {
  const events: DomainEvent<EventName>[] = [];
  let done!: (e: DomainEvent<EventName>[]) => void;
  const received = new Promise<DomainEvent<EventName>[]>((r) => (done = r));
  const handler = (e: DomainEvent<EventName>) => {
    events.push(e);
    if (events.length === count) done(events);
  };
  return { handler, received, events };
};

const nextTicks = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};

describe('platform-domain-events', () => {
  let app: INestApplication | undefined;

  const boot = async (subs: Subscription[]) => {
    subscriptions = subs;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, PublisherModule, SubscriberModule, SecondSubscriberModule],
    }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app.get(EventBus);
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    subscriptions = [];
    lastPublished = undefined;
    jest.restoreAllMocks();
  });

  it('Subscriber in another module receives the payload', async () => {
    const sub = collect();
    await boot([
      { name: 'ApplicationSubmitted', subscriber: 'test.decisioning', handler: sub.handler },
    ]);

    const { body } = await request(app!.getHttpServer()).post('/v1/test-events').expect(201);
    const [event] = await sub.received;

    expect(event).toMatchObject({
      id: body.id,
      name: 'ApplicationSubmitted',
      tenantId: TENANT_A,
      payload: lastPublished,
    });
    expect(event.occurredAt).toBeInstanceOf(Date);
    await nextTicks();
    expect(sub.events).toHaveLength(1);
  });

  it('Every subscriber receives the event', async () => {
    const first = collect();
    const second = collect();
    const bus = await boot([
      { name: 'DecisionMade', subscriber: 'test.offers', handler: first.handler },
      {
        name: 'DecisionMade',
        subscriber: 'test.notifications',
        handler: second.handler,
        inSecondModule: true,
      },
    ]);

    const id = bus.publish('DecisionMade', TENANT_A, {
      applicationId: randomUUID(),
      decisionRecordId: randomUUID(),
      outcome: 'approved',
      grade: 'A',
      recommendedTerms: { amount: money('150000.00'), tenorMonths: 24, annualRate: money('14.40') },
      reasonCodes: [],
    });

    expect((await first.received)[0].id).toBe(id);
    expect((await second.received)[0].id).toBe(id);
  });

  it("Subscriber receives the publisher's tenant", async () => {
    const sub = collect(2);
    const bus = await boot([
      { name: 'ApplicationSubmitted', subscriber: 'test.decisioning', handler: sub.handler },
    ]);
    const forA = submitted();
    const forB = submitted();

    bus.publish('ApplicationSubmitted', TENANT_A, forA);
    bus.publish('ApplicationSubmitted', TENANT_B, forB);
    const [a, b] = await sub.received;

    expect(a).toMatchObject({ tenantId: TENANT_A, payload: forA });
    expect(b).toMatchObject({ tenantId: TENANT_B, payload: forB });
    expect(a.payload).not.toEqual(forB);
    expect(b.payload).not.toEqual(forA);
  });

  it('Throwing subscriber does not affect other subscribers', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const second = collect();
    const bus = await boot([
      {
        name: 'ApplicationSubmitted',
        subscriber: 'test.throws',
        handler: () => {
          throw new Error('boom');
        },
      },
      { name: 'ApplicationSubmitted', subscriber: 'test.second', handler: second.handler },
    ]);

    const id = bus.publish('ApplicationSubmitted', TENANT_A, submitted());

    expect((await second.received)[0].id).toBe(id);
  });

  it("Throwing subscriber does not affect the publisher's response", async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    await boot([
      {
        name: 'ApplicationSubmitted',
        subscriber: 'test.rejects',
        handler: () => Promise.reject(new Error('boom')),
      },
    ]);

    const res = await request(app!.getHttpServer()).post('/v1/test-events');

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String) });
    await nextTicks();
    expect(error).toHaveBeenCalledWith(expect.stringContaining(res.body.id));
  });

  it('Slow subscriber does not delay the publisher', async () => {
    const started = collect();
    const bus = await boot([
      {
        name: 'ApplicationSubmitted',
        subscriber: 'test.slow',
        handler: (e) => {
          started.handler(e);
          return new Promise(() => {});
        },
      },
    ]);

    const id = bus.publish('ApplicationSubmitted', TENANT_A, submitted());

    expect(id).toEqual(expect.any(String));
    expect((await started.received)[0].id).toBe(id);
  });

  it('Subscriber failure is logged without personal data', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const)
      jest.spyOn(Logger.prototype, m).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(' '));
      });
    for (const stream of [process.stdout, process.stderr])
      jest.spyOn(stream, 'write').mockImplementation((chunk: unknown) => {
        lines.push(String(chunk));
        return true;
      });
    const error = jest.mocked(Logger.prototype.error);
    const payload = submitted();
    const bus = await boot([
      {
        name: 'ApplicationSubmitted',
        subscriber: 'test.leaky',
        handler: (e) => {
          const p = e.payload as DomainEvents['ApplicationSubmitted'];
          throw new Error(`cannot screen ${p.displayName} born ${p.birthDate}`);
        },
      },
    ]);

    const id = bus.publish('ApplicationSubmitted', TENANT_A, payload);
    await nextTicks();

    expect(error).toHaveBeenCalledTimes(1);
    const [logged] = error.mock.calls[0] as string[];
    expect(logged).toContain(id);
    expect(logged).toContain('ApplicationSubmitted');
    expect(logged).toContain('test.leaky');
    for (const line of lines) {
      expect(line).not.toContain('Synthetic Applicant One');
      expect(line).not.toContain('1990-01-01');
    }
  });

  describe('module boundaries', () => {
    const repoRoot = resolve(__dirname, '../../..');
    const eslintBin = resolve(dirname(require.resolve('eslint/package.json')), 'bin/eslint.js');
    // Lints a virtual file at `path` (relative to apps/api/src); nothing is written to disk.
    // A child process because Jest cannot load the ESM eslint.config.mjs in-process.
    const boundaryErrors = async (path: string, code: string) => {
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [
          eslintBin,
          '--format',
          'json',
          '--stdin',
          '--stdin-filename',
          resolve(repoRoot, 'apps/api/src', path),
        ],
        { cwd: repoRoot, input: code, encoding: 'utf8' },
      );
      if (status !== 0 && status !== 1) throw new Error(`eslint exited ${status}: ${stderr}`);
      const [result] = JSON.parse(stdout) as ESLint.LintResult[];
      return result.messages.filter((m) => m.ruleId === 'boundaries/dependencies');
    };

    it("Deep import of another module's entity fails lint", async () => {
      const errors = await boundaryErrors(
        'integration-hub/probe.ts',
        "import { Holiday } from '../platform/holiday.entity';\nexport const probe = Holiday;\n",
      );
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toContain('platform');
    });

    it("Import of another module's index passes lint", async () => {
      const errors = await boundaryErrors(
        'integration-hub/probe.ts',
        [
          "import { money } from '../common/money';",
          "import { PlatformModule } from '../platform';",
          "import { CoreBankingClient } from './core-banking/core-banking';",
          'export const probe = [money, PlatformModule, CoreBankingClient];',
          '',
        ].join('\n'),
      );
      expect(errors).toEqual([]);
    });

    it('Shared code importing a module fails lint', async () => {
      const errors = await boundaryErrors(
        'common/probe.ts',
        "import { IntegrationHubModule } from '../integration-hub';\nexport const probe = IntegrationHubModule;\n",
      );
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toContain('integration-hub');
    });
  });
});
