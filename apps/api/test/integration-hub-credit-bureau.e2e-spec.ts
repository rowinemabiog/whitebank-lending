import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { formatMoney } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import {
  CreditBureauClient,
  ProviderUnavailable,
  runCreditBureauConformance,
} from '../src/integration-hub';
import { BrokenCreditBureau } from './fixtures/broken-credit-bureau';

describe('integration-hub-credit-bureau', () => {
  const VARS = ['CREDIT_BUREAU_MODE', 'CREDIT_BUREAU_TIMEOUT_MS', 'CORE_BANKING_MODE', 'NODE_ENV'];
  const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  let app: INestApplication | undefined;

  const setEnv = (vars: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries({ NODE_ENV: 'test', ...vars }))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };

  const boot = async (vars: Record<string, string | undefined> = {}) => {
    setEnv({ CREDIT_BUREAU_MODE: 'simulated', ...vars });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app.get(CreditBureauClient);
  };

  const pull = async (subjectRef: string, vars?: Record<string, string | undefined>) =>
    (await boot(vars)).pull({ subjectRef });

  // A boot that fails leaves the DataSource TypeORM already opened; close it so Jest can exit.
  const startupError = async (vars: Record<string, string | undefined>) => {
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

  const failure = async (subjectRef: string, vars?: Record<string, string | undefined>) => {
    const client = await boot(vars);
    const start = performance.now();
    const error = await client.pull({ subjectRef }).catch((e: unknown) => e);
    return { error: error as ProviderUnavailable, ms: performance.now() - start };
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    setEnv(saved);
  });

  it('Unknown reference returns no-hit', async () => {
    expect(await pull('SYN-NOBODY')).toEqual({ outcome: 'no-hit', providerMode: 'simulated' });
  });

  it('Thin-file persona returns a hit without a score', async () => {
    expect(await pull('SYN-THIN-FILE')).toEqual({
      outcome: 'hit',
      providerMode: 'simulated',
      score: null,
      activeLoans: [],
      worstDelinquencyDays: 0,
    });
  });

  it('Prime persona returns a report labelled simulated', async () => {
    const report = await pull('SYN-F1-PRIME', { CREDIT_BUREAU_MODE: undefined });
    expect(
      report.outcome === 'hit' && {
        ...report,
        activeLoans: report.activeLoans.map((l) => ({
          productType: l.productType,
          outstandingBalance: formatMoney(l.outstandingBalance),
          monthlyInstallment: formatMoney(l.monthlyInstallment),
        })),
      },
    ).toEqual({
      outcome: 'hit',
      providerMode: 'simulated',
      score: 780,
      activeLoans: [
        { productType: 'personal', outstandingBalance: '85000.00', monthlyInstallment: '4500.00' },
      ],
      worstDelinquencyDays: 0,
    });
  });

  it('F2 thin-file persona returns a thin file with one credit card', async () => {
    const report = await pull('SYN-F2-THIN');
    expect(
      report.outcome === 'hit' && {
        ...report,
        activeLoans: report.activeLoans.map((l) => ({
          productType: l.productType,
          outstandingBalance: formatMoney(l.outstandingBalance),
          monthlyInstallment: formatMoney(l.monthlyInstallment),
        })),
      },
    ).toEqual({
      outcome: 'hit',
      providerMode: 'simulated',
      score: null,
      activeLoans: [
        {
          productType: 'credit-card',
          outstandingBalance: '42000.00',
          monthlyInstallment: '6000.00',
        },
      ],
      worstDelinquencyDays: 0,
    });
  });

  it('Outage persona returns provider unavailable within the timeout', async () => {
    const { error, ms } = await failure('SYN-OUTAGE', { CREDIT_BUREAU_TIMEOUT_MS: '200' });
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['credit-bureau', 'outage']);
    expect(ms).toBeLessThan(200);
  });

  it('Bureau outage persona fails only the bureau', async () => {
    const { error } = await failure('SYN-BUREAU-OUTAGE');
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['credit-bureau', 'outage']);
  });

  it('Malformed reply returns provider unavailable without a crash', async () => {
    const { error } = await failure('SYN-MALFORMED');
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['credit-bureau', 'malformed']);
    expect((await app!.get(CreditBureauClient).pull({ subjectRef: 'SYN-F1-PRIME' })).outcome).toBe(
      'hit',
    );
  });

  it('Unanswered pull times out as provider unavailable', async () => {
    const { error, ms } = await failure('SYN-TIMEOUT', { CREDIT_BUREAU_TIMEOUT_MS: '200' });
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['credit-bureau', 'timeout']);
    expect(ms).toBeGreaterThanOrEqual(190);
    expect(ms).toBeLessThan(1000);
  });

  it('Invalid bureau timeout is refused', async () => {
    expect(await startupError({ CREDIT_BUREAU_TIMEOUT_MS: 'soon' })).toContain(
      'positive whole number of milliseconds',
    );
  });

  it('Live bureau mode is refused outside production', async () => {
    expect(await startupError({ CREDIT_BUREAU_MODE: 'live' })).toContain(
      'live mode is not allowed outside production',
    );
  });

  it('Production requires a bureau provider mode', async () => {
    expect(
      await startupError({
        NODE_ENV: 'production',
        CORE_BANKING_MODE: 'simulated',
        CREDIT_BUREAU_MODE: undefined,
      }),
    ).toContain('CREDIT_BUREAU_MODE must be set in production');
  });

  it('Unknown bureau provider mode is refused', async () => {
    expect(await startupError({ CREDIT_BUREAU_MODE: 'mock' })).toContain(
      'simulated, sandbox, live',
    );
  });

  it('Bureau mode without a provider is refused', async () => {
    expect(await startupError({ CREDIT_BUREAU_MODE: 'sandbox' })).toContain(
      'no sandbox credit bureau provider yet',
    );
  });

  it('Conformance suite passes the simulator and fails a broken provider', async () => {
    const subjects = { hit: 'SYN-F1-PRIME', thinFile: 'SYN-THIN-FILE', noHit: 'SYN-NOBODY' };
    expect(await runCreditBureauConformance(await boot(), subjects, 'simulated')).toEqual([]);
    const broken = await runCreditBureauConformance(
      new BrokenCreditBureau(),
      subjects,
      'simulated',
    );
    expect(broken).toEqual(
      expect.arrayContaining([
        expect.stringContaining('hit: score is not null or a whole number from 300 to 850'),
        expect.stringContaining('providerMode'),
        expect.stringContaining('outstandingBalance'),
      ]),
    );
  });
});
