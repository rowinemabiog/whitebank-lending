import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { formatMoney, money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import {
  IncomeVerification,
  IncomeVerificationClient,
  ProviderUnavailable,
  runIncomeVerificationConformance,
} from '../src/integration-hub';
import { BrokenIncomeVerification } from './fixtures/broken-income-verification';

describe('integration-hub-income-verification', () => {
  const VARS = [
    'INCOME_VERIFICATION_MODE',
    'INCOME_VERIFICATION_TIMEOUT_MS',
    'CREDIT_BUREAU_MODE',
    'KYC_MODE',
    'AML_MODE',
    'FRAUD_MODE',
    'CORE_BANKING_MODE',
    'NODE_ENV',
  ];
  const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  let app: INestApplication | undefined;

  const setEnv = (vars: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries({ NODE_ENV: 'test', ...vars }))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };

  const boot = async (vars: Record<string, string | undefined> = {}) => {
    setEnv({ INCOME_VERIFICATION_MODE: 'simulated', ...vars });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app.get(IncomeVerificationClient);
  };

  const inquiry = (applicantRef: string, declared = '50000.00') => ({
    applicantRef,
    declaredMonthlyIncome: money(declared),
  });

  const verify = async (
    applicantRef: string,
    declared: string,
    vars?: Record<string, string | undefined>,
  ) => (await boot(vars)).verify(inquiry(applicantRef, declared));

  const plain = (r: IncomeVerification) =>
    r.outcome === 'verified'
      ? { ...r, verifiedMonthlyIncome: formatMoney(r.verifiedMonthlyIncome) }
      : r;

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

  const failure = async (applicantRef: string, vars?: Record<string, string | undefined>) => {
    const client = await boot(vars);
    const start = performance.now();
    const error = await client.verify(inquiry(applicantRef)).catch((e: unknown) => e);
    return { error: error as ProviderUnavailable, ms: performance.now() - start };
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    setEnv(saved);
  });

  it('Unknown reference returns unverified', async () => {
    expect(await verify('SYN-NOBODY', '50000.00')).toEqual({
      outcome: 'unverified',
      providerMode: 'simulated',
    });
  });

  it('No-record persona returns unverified', async () => {
    expect(await verify('SYN-NO-INCOME-RECORD', '56000.00')).toEqual({
      outcome: 'unverified',
      providerMode: 'simulated',
    });
  });

  it('Prime persona returns verified income equal to declared, labelled simulated', async () => {
    const result = await verify('SYN-F1-PRIME', '78000.00', {
      INCOME_VERIFICATION_MODE: undefined,
    });
    expect(plain(result)).toEqual({
      outcome: 'verified',
      providerMode: 'simulated',
      verifiedMonthlyIncome: '78000.00',
      source: 'payroll',
      employer: 'Lumen Health Systems',
      monthsOfHistory: 72,
    });
  });

  it('Mismatch persona returns verified income more than 15% below declared', async () => {
    expect(plain(await verify('SYN-INCOME-MISMATCH', '85000.00'))).toEqual({
      outcome: 'verified',
      providerMode: 'simulated',
      verifiedMonthlyIncome: '63750.00',
      source: 'employer',
      employer: 'Meridian Logistics Inc.',
      monthsOfHistory: 18,
    });
  });

  it('F2 thin-file persona returns verified income equal to declared', async () => {
    expect(plain(await verify('SYN-F2-THIN', '56000.00'))).toEqual({
      outcome: 'verified',
      providerMode: 'simulated',
      verifiedMonthlyIncome: '56000.00',
      source: 'payroll',
      employer: 'Brightline BPO Services',
      monthsOfHistory: 36,
    });
  });

  it('Income outage persona returns provider unavailable within the timeout', async () => {
    const { error, ms } = await failure('SYN-OUTAGE', { INCOME_VERIFICATION_TIMEOUT_MS: '200' });
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['income-verification', 'outage']);
    expect(ms).toBeLessThan(200);
  });

  it('Malformed income reply returns provider unavailable without a crash', async () => {
    const { error } = await failure('SYN-MALFORMED');
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['income-verification', 'malformed']);
    const next = await app!.get(IncomeVerificationClient).verify(inquiry('SYN-F1-PRIME'));
    expect(next.outcome).toBe('verified');
  });

  it('Unanswered income verification times out as provider unavailable', async () => {
    const { error, ms } = await failure('SYN-TIMEOUT', { INCOME_VERIFICATION_TIMEOUT_MS: '200' });
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['income-verification', 'timeout']);
    expect(ms).toBeGreaterThanOrEqual(190);
    expect(ms).toBeLessThan(1000);
  });

  it('Invalid income verification timeout is refused', async () => {
    expect(await startupError({ INCOME_VERIFICATION_TIMEOUT_MS: 'soon' })).toContain(
      'positive whole number of milliseconds',
    );
  });

  it('Live income verification mode is refused outside production', async () => {
    expect(await startupError({ INCOME_VERIFICATION_MODE: 'live' })).toContain(
      'live mode is not allowed outside production',
    );
  });

  it('Production requires an income verification provider mode', async () => {
    expect(
      await startupError({
        NODE_ENV: 'production',
        CORE_BANKING_MODE: 'simulated',
        CREDIT_BUREAU_MODE: 'simulated',
        KYC_MODE: 'simulated',
        AML_MODE: 'simulated',
        FRAUD_MODE: 'simulated',
        INCOME_VERIFICATION_MODE: undefined,
      }),
    ).toContain('INCOME_VERIFICATION_MODE must be set in production');
  });

  it('Unknown income verification provider mode is refused', async () => {
    expect(await startupError({ INCOME_VERIFICATION_MODE: 'mock' })).toContain(
      'simulated, sandbox, live',
    );
  });

  it('Income verification mode without a provider is refused', async () => {
    expect(await startupError({ INCOME_VERIFICATION_MODE: 'sandbox' })).toContain(
      'no sandbox income verification provider yet',
    );
  });

  it('Income conformance suite passes the simulator and fails a broken provider', async () => {
    const subjects = { verified: 'SYN-F1-PRIME', unverified: 'SYN-NOBODY' };
    expect(await runIncomeVerificationConformance(await boot(), subjects, 'simulated')).toEqual([]);
    const broken = await runIncomeVerificationConformance(
      new BrokenIncomeVerification(),
      subjects,
      'simulated',
    );
    expect(broken).toEqual(
      expect.arrayContaining([
        expect.stringContaining('verifiedMonthlyIncome'),
        expect.stringContaining('providerMode'),
        expect.stringContaining('source'),
      ]),
    );
  });
});
