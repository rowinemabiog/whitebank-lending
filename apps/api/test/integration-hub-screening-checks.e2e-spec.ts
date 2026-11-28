import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import {
  AmlClient,
  FraudClient,
  KycClient,
  ProviderUnavailable,
  runAmlConformance,
  runFraudConformance,
  runKycConformance,
} from '../src/integration-hub';
import { BrokenAml, BrokenFraud, BrokenKyc } from './fixtures/broken-screening';

type Env = Record<string, string | undefined>;

const CATEGORIES = [
  {
    category: 'kyc',
    var: 'KYC',
    label: 'KYC',
    call: (app: INestApplication, subjectRef: string) => app.get(KycClient).verify({ subjectRef }),
  },
  {
    category: 'aml',
    var: 'AML',
    label: 'AML',
    call: (app: INestApplication, subjectRef: string) => app.get(AmlClient).screen({ subjectRef }),
  },
  {
    category: 'fraud',
    var: 'FRAUD',
    label: 'fraud',
    call: (app: INestApplication, subjectRef: string) =>
      app.get(FraudClient).assess({ subjectRef }),
  },
];

describe('integration-hub-screening-checks', () => {
  const VARS = [
    ...CATEGORIES.flatMap((c) => [`${c.var}_MODE`, `${c.var}_TIMEOUT_MS`]),
    'CREDIT_BUREAU_MODE',
    'CORE_BANKING_MODE',
    'NODE_ENV',
  ];
  const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  let app: INestApplication | undefined;

  const setEnv = (vars: Env) => {
    for (const [k, v] of Object.entries({ NODE_ENV: 'test', ...vars }))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };

  const SIMULATED: Env = {
    ...Object.fromEntries(CATEGORIES.map((c) => [`${c.var}_TIMEOUT_MS`, undefined])),
    KYC_MODE: 'simulated',
    AML_MODE: 'simulated',
    FRAUD_MODE: 'simulated',
  };
  const TIMEOUTS_200: Env = {
    KYC_TIMEOUT_MS: '200',
    AML_TIMEOUT_MS: '200',
    FRAUD_TIMEOUT_MS: '200',
  };

  const boot = async (vars: Env = {}) => {
    setEnv({ ...SIMULATED, ...vars });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app;
  };

  const screenAll = async (subjectRef: string, vars?: Env) => {
    const a = await boot(vars);
    return {
      kyc: await a.get(KycClient).verify({ subjectRef }),
      aml: await a.get(AmlClient).screen({ subjectRef }),
      fraud: await a.get(FraudClient).assess({ subjectRef }),
    };
  };

  const failures = async (subjectRef: string) =>
    Promise.all(
      CATEGORIES.map(async ({ category, call }) => {
        const start = performance.now();
        const error = (await call(app!, subjectRef).catch(
          (e: unknown) => e,
        )) as ProviderUnavailable;
        const ms = performance.now() - start;
        return {
          category,
          error: error instanceof ProviderUnavailable && [error.category, error.reason],
          ms,
        };
      }),
    );

  // A boot that fails leaves the DataSource TypeORM already opened; close it so Jest can exit.
  const startupError = async (vars: Env) => {
    setEnv(vars);
    const opened: Promise<DataSource>[] = [];
    const initialize = DataSource.prototype.initialize;
    const spy = jest.spyOn(DataSource.prototype, 'initialize').mockImplementation(function (
      this: DataSource,
    ) {
      const ready = initialize.call(this);
      opened.push(ready);
      return ready;
    });
    try {
      await Test.createTestingModule({ imports: [AppModule] }).compile();
      return 'started';
    } catch (e) {
      return (e as Error).message;
    } finally {
      spy.mockRestore();
      await Promise.all(opened.map((ready) => ready.then((ds) => ds.destroy()).catch(() => {})));
    }
  };

  const startupErrors = async (vars: (c: (typeof CATEGORIES)[number]) => Env) => {
    const messages: string[] = [];
    for (const c of CATEGORIES) messages.push(await startupError({ ...SIMULATED, ...vars(c) }));
    return messages;
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    setEnv(saved);
  });

  it('KYC-fail persona fails identity verification with reasons', async () => {
    expect((await screenAll('SYN-KYC-FAIL')).kyc).toEqual({
      outcome: 'fail',
      liveness: 'fail',
      reasons: ['face-mismatch', 'liveness-failed'],
      providerMode: 'simulated',
    });
  });

  it('Sanctions persona returns an AML match with list and summary', async () => {
    expect((await screenAll('SYN-F6-SANCTIONS')).aml).toEqual({
      outcome: 'match',
      providerMode: 'simulated',
      matches: [{ listName: 'OFAC SDN (simulated)', summary: '94% name match (synthetic)' }],
    });
  });

  it('Fraud persona returns high risk with signals', async () => {
    const { fraud } = await screenAll('SYN-FRAUD-HIGH');
    expect(fraud).toEqual({
      riskLevel: 'high',
      providerMode: 'simulated',
      signals: [
        { code: 'velocity', description: expect.stringMatching(/\S/) },
        { code: 'duplicate-identity', description: expect.stringMatching(/\S/) },
      ],
    });
  });

  const NEUTRAL = {
    kyc: { outcome: 'pass', liveness: 'pass', reasons: [], providerMode: 'simulated' },
    aml: { outcome: 'clear', providerMode: 'simulated' },
    fraud: { riskLevel: 'low', signals: [], providerMode: 'simulated' },
  };

  it('Prime persona passes all three screening checks, labelled simulated', async () => {
    expect(
      await screenAll('SYN-F1-PRIME', {
        KYC_MODE: undefined,
        AML_MODE: undefined,
        FRAUD_MODE: undefined,
      }),
    ).toEqual(NEUTRAL);
  });

  it('Unknown reference passes every screening check', async () => {
    expect(await screenAll('SYN-NOBODY')).toEqual(NEUTRAL);
  });

  it('Outage persona returns provider unavailable in each screening category', async () => {
    await boot(TIMEOUTS_200);
    const results = await failures('SYN-OUTAGE');
    expect(results.map((r) => r.error)).toEqual(CATEGORIES.map((c) => [c.category, 'outage']));
    for (const r of results) expect([r.category, r.ms < 200]).toEqual([r.category, true]);
  });

  it('Malformed screening reply returns provider unavailable without a crash', async () => {
    await boot();
    expect((await failures('SYN-MALFORMED')).map((r) => r.error)).toEqual(
      CATEGORIES.map((c) => [c.category, 'malformed']),
    );
    for (const { category, call } of CATEGORIES)
      expect([category, await call(app!, 'SYN-F1-PRIME')]).toEqual([
        category,
        NEUTRAL[category as keyof typeof NEUTRAL],
      ]);
  });

  it('Unanswered screening check times out as provider unavailable', async () => {
    await boot(TIMEOUTS_200);
    const results = await failures('SYN-TIMEOUT');
    expect(results.map((r) => r.error)).toEqual(CATEGORIES.map((c) => [c.category, 'timeout']));
    for (const r of results)
      expect([r.category, r.ms >= 190, r.ms < 1000]).toEqual([r.category, true, true]);
  });

  it('Invalid screening timeout is refused', async () => {
    const messages = await startupErrors((c) => ({ [`${c.var}_TIMEOUT_MS`]: 'soon' }));
    CATEGORIES.forEach((c, i) =>
      expect(messages[i]).toContain(
        `${c.var}_TIMEOUT_MS must be a positive whole number of milliseconds`,
      ),
    );
  });

  it('Live screening mode is refused outside production', async () => {
    const messages = await startupErrors((c) => ({ [`${c.var}_MODE`]: 'live' }));
    CATEGORIES.forEach((c, i) =>
      expect(messages[i]).toContain(`${c.var}_MODE: live mode is not allowed outside production`),
    );
  });

  it('Production requires each screening provider mode', async () => {
    const messages = await startupErrors((c) => ({
      NODE_ENV: 'production',
      CORE_BANKING_MODE: 'simulated',
      CREDIT_BUREAU_MODE: 'simulated',
      [`${c.var}_MODE`]: undefined,
    }));
    CATEGORIES.forEach((c, i) =>
      expect(messages[i]).toContain(`${c.var}_MODE must be set in production`),
    );
  });

  it('Unknown screening provider mode is refused', async () => {
    const messages = await startupErrors((c) => ({ [`${c.var}_MODE`]: 'mock' }));
    CATEGORIES.forEach((c, i) =>
      expect(messages[i]).toContain(`${c.var}_MODE must be one of simulated, sandbox, live`),
    );
  });

  it('Screening mode without a provider is refused', async () => {
    const messages = await startupErrors((c) => ({ [`${c.var}_MODE`]: 'sandbox' }));
    CATEGORIES.forEach((c, i) =>
      expect(messages[i]).toContain(`no sandbox ${c.label} provider yet`),
    );
  });

  it('Screening conformance suites pass the simulators and fail broken providers', async () => {
    const a = await boot();
    const kyc = { pass: 'SYN-F1-PRIME', fail: 'SYN-KYC-FAIL' };
    const aml = { clear: 'SYN-F1-PRIME', match: 'SYN-F6-SANCTIONS' };
    const fraud = { low: 'SYN-F1-PRIME', high: 'SYN-FRAUD-HIGH' };
    expect(await runKycConformance(a.get(KycClient), kyc, 'simulated')).toEqual([]);
    expect(await runAmlConformance(a.get(AmlClient), aml, 'simulated')).toEqual([]);
    expect(await runFraudConformance(a.get(FraudClient), fraud, 'simulated')).toEqual([]);

    expect(await runKycConformance(new BrokenKyc(), kyc, 'simulated')).toEqual(
      expect.arrayContaining([
        expect.stringContaining('providerMode'),
        expect.stringContaining('pass: a pass must have liveness pass and no reasons'),
      ]),
    );
    expect(await runAmlConformance(new BrokenAml(), aml, 'simulated')).toEqual(
      expect.arrayContaining([
        expect.stringContaining('providerMode'),
        expect.stringContaining('match: matches is not a non-empty list'),
      ]),
    );
    expect(await runFraudConformance(new BrokenFraud(), fraud, 'simulated')).toEqual(
      expect.arrayContaining([
        expect.stringContaining('providerMode'),
        expect.stringContaining('high: a medium or high risk must give a signal'),
      ]),
    );
  });
});
