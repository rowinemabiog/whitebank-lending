import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { formatMoney } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import {
  ProviderUnavailable,
  runStatementAnalysisConformance,
  StatementAnalysis,
  StatementAnalysisClient,
} from '../src/integration-hub';
import { BrokenStatementAnalysis } from './fixtures/broken-statement-analysis';

describe('integration-hub-statement-analysis', () => {
  const OTHER_MODES = [
    'CORE_BANKING_MODE',
    'CREDIT_BUREAU_MODE',
    'KYC_MODE',
    'AML_MODE',
    'FRAUD_MODE',
    'INCOME_VERIFICATION_MODE',
    'ESIGNATURE_MODE',
  ];
  const VARS = [
    'STATEMENT_ANALYSIS_MODE',
    'STATEMENT_ANALYSIS_TIMEOUT_MS',
    'NODE_ENV',
    ...OTHER_MODES,
  ];
  const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  let app: INestApplication | undefined;

  const setEnv = (vars: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries({ NODE_ENV: 'test', ...vars }))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };

  const boot = async (vars: Record<string, string | undefined> = {}) => {
    setEnv({ STATEMENT_ANALYSIS_MODE: 'simulated', ...vars });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app.get(StatementAnalysisClient);
  };

  const inquiry = (applicantRef: string, count = 1) => ({
    applicantRef,
    statements: Array.from({ length: count }, (_, i) => ({
      fileName: `statement-${i + 1}.pdf`,
      contentType: 'application/pdf',
      content: Buffer.from('synthetic statement'),
    })),
  });

  const plain = (r: StatementAnalysis) =>
    r.outcome === 'analysed'
      ? {
          ...r,
          averageMonthlySalaryCredit: formatMoney(r.averageMonthlySalaryCredit),
          recurringObligations: r.recurringObligations.map((o) => ({
            description: o.description,
            monthlyAmount: formatMoney(o.monthlyAmount),
          })),
          averageDailyBalance: formatMoney(r.averageDailyBalance),
        }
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
    const error = await client.analyse(inquiry(applicantRef)).catch((e: unknown) => e);
    return { error: error as ProviderUnavailable, ms: performance.now() - start };
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    setEnv(saved);
  });

  it('Unknown reference returns no analysis', async () => {
    expect(await (await boot()).analyse(inquiry('SYN-NOBODY'))).toEqual({
      outcome: 'no-analysis',
      providerMode: 'simulated',
    });
  });

  it('F2 thin-file persona returns salary over 3 of 3 months, labelled simulated', async () => {
    const client = await boot({ STATEMENT_ANALYSIS_MODE: undefined });
    expect(plain(await client.analyse(inquiry('SYN-F2-THIN', 3)))).toEqual({
      outcome: 'analysed',
      providerMode: 'simulated',
      averageMonthlySalaryCredit: '54800.00',
      monthsCovered: 3,
      monthsWithSalaryCredit: 3,
      recurringObligations: [
        { description: 'Credit card payment (synthetic)', monthlyAmount: '6000.00' },
      ],
      averageDailyBalance: '18450.00',
      returnedItems: 0,
    });
  });

  it('Statement analysis outage persona returns provider unavailable within the timeout', async () => {
    const { error, ms } = await failure('SYN-OUTAGE', { STATEMENT_ANALYSIS_TIMEOUT_MS: '200' });
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['statement-analysis', 'outage']);
    expect(ms).toBeLessThan(200);
  });

  it('Malformed statement analysis reply returns provider unavailable without a crash', async () => {
    const { error } = await failure('SYN-MALFORMED');
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['statement-analysis', 'malformed']);
    const next = await app!.get(StatementAnalysisClient).analyse(inquiry('SYN-F2-THIN'));
    expect(next.outcome).toBe('analysed');
  });

  it('Unanswered statement analysis times out as provider unavailable', async () => {
    const { error, ms } = await failure('SYN-TIMEOUT', { STATEMENT_ANALYSIS_TIMEOUT_MS: '200' });
    expect(error).toBeInstanceOf(ProviderUnavailable);
    expect([error.category, error.reason]).toEqual(['statement-analysis', 'timeout']);
    expect(ms).toBeGreaterThanOrEqual(190);
    expect(ms).toBeLessThan(1000);
  });

  it('Invalid statement analysis timeout is refused', async () => {
    expect(await startupError({ STATEMENT_ANALYSIS_TIMEOUT_MS: 'soon' })).toContain(
      'positive whole number of milliseconds',
    );
  });

  it('Live statement analysis mode is refused outside production', async () => {
    expect(await startupError({ STATEMENT_ANALYSIS_MODE: 'live' })).toContain(
      'live mode is not allowed outside production',
    );
  });

  it('Production requires a statement analysis provider mode', async () => {
    expect(
      await startupError({
        NODE_ENV: 'production',
        ...Object.fromEntries(OTHER_MODES.map((v) => [v, 'simulated'])),
        STATEMENT_ANALYSIS_MODE: undefined,
      }),
    ).toContain('STATEMENT_ANALYSIS_MODE must be set in production');
  });

  it('Unknown statement analysis provider mode is refused', async () => {
    expect(await startupError({ STATEMENT_ANALYSIS_MODE: 'mock' })).toContain(
      'simulated, sandbox, live',
    );
  });

  it('Statement analysis mode without a provider is refused', async () => {
    expect(await startupError({ STATEMENT_ANALYSIS_MODE: 'sandbox' })).toContain(
      'no sandbox statement analysis provider yet',
    );
  });

  it('Statement analysis conformance suite passes the simulator and fails a broken provider', async () => {
    const subjects = { analysed: 'SYN-F2-THIN', notAnalysed: 'SYN-NOBODY' };
    expect(await runStatementAnalysisConformance(await boot(), subjects, 'simulated')).toEqual([]);
    const broken = await runStatementAnalysisConformance(
      new BrokenStatementAnalysis(),
      subjects,
      'simulated',
    );
    expect(broken).toEqual(
      expect.arrayContaining([
        expect.stringContaining('averageMonthlySalaryCredit'),
        expect.stringContaining('providerMode'),
        expect.stringContaining('monthsWithSalaryCredit'),
      ]),
    );
  });
});
