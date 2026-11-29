import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Decimal, formatMoney, money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import {
  CoreBankingClient,
  CoreProductNotFound,
  CoreUnavailable,
  Quote,
} from '../src/integration-hub';

// No HTTP endpoint: Scenarios run against the booted AppModule (openspec/config.yaml, rules.tasks).
describe('integration-hub-core-banking', () => {
  const saved = { mode: process.env.CORE_BANKING_MODE, nodeEnv: process.env.NODE_ENV };
  let app: INestApplication | undefined;

  const setEnv = (mode: string | undefined, nodeEnv = 'test') => {
    if (mode === undefined) delete process.env.CORE_BANKING_MODE;
    else process.env.CORE_BANKING_MODE = mode;
    process.env.NODE_ENV = nodeEnv;
  };

  const boot = async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app.get(CoreBankingClient);
  };

  // A boot that fails leaves the DataSource TypeORM already opened; close it so Jest can exit.
  const startupError = async () => {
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

  afterEach(async () => {
    await app?.close();
    app = undefined;
    setEnv(saved.mode, saved.nodeEnv);
  });

  const quote = async (code: string, rate = '14.40') =>
    (await boot()).quote(code, money('150000.00'), 24, money(rate));

  const fmt = (q: Quote) => ({
    providerMode: q.providerMode,
    installment: formatMoney(q.installment),
    totalInterest: formatMoney(q.totalInterest),
    totalRepayable: formatMoney(q.totalRepayable),
    eir: formatMoney(q.eir),
    schedule: q.schedule.map((l) =>
      [l.period, l.installment, l.principal, l.interest, l.balance]
        .map((v) => (v instanceof Decimal ? formatMoney(v) : v))
        .join(' '),
    ),
  });

  it('Live mode is refused outside production', async () => {
    setEnv('live');
    expect(await startupError()).toContain('live mode is not allowed outside production');
  });

  it('Production requires a provider mode', async () => {
    setEnv(undefined, 'production');
    expect(await startupError()).toContain('CORE_BANKING_MODE must be set in production');
  });

  it('Unknown provider mode is refused', async () => {
    setEnv('mock');
    expect(await startupError()).toContain('simulated, sandbox, live');
  });

  it('Mode without a provider is refused', async () => {
    setEnv('sandbox');
    expect(await startupError()).toContain('no sandbox core banking provider yet');
  });

  it('Add-on quote matches the hand-checked fixture', async () => {
    setEnv('simulated');
    const balance = (k: number) =>
      formatMoney(new Decimal(150000).minus(new Decimal(6250).times(k)));
    expect(fmt(await quote('SIM-PL'))).toEqual({
      providerMode: 'simulated',
      installment: '8050.00',
      totalInterest: '43200.00',
      totalRepayable: '193200.00',
      eir: '28.81',
      schedule: Array.from(
        { length: 24 },
        (_, i) => `${i + 1} 8050.00 6250.00 1800.00 ${balance(i + 1)}`,
      ),
    });
  });

  it('Annuity quote matches the hand-checked fixture', async () => {
    setEnv('simulated');
    // Computed independently with Python `decimal` (34 digits, ROUND_HALF_UP): installment
    // round2(P·r/(1-(1+r)^-n)), interest round2(balance·r), last line takes the remaining balance.
    // EIR: bisection on the NPV of these 24 installments, annualised (1+m)^12-1.
    // Columns: period, installment, principal, interest, balance.
    expect(fmt(await quote('SIM-HL', '12.00'))).toEqual({
      providerMode: 'simulated',
      installment: '7061.02',
      totalInterest: '19464.49',
      totalRepayable: '169464.49',
      eir: '12.68',
      schedule: [
        '1 7061.02 5561.02 1500.00 144438.98',
        '2 7061.02 5616.63 1444.39 138822.35',
        '3 7061.02 5672.80 1388.22 133149.55',
        '4 7061.02 5729.52 1331.50 127420.03',
        '5 7061.02 5786.82 1274.20 121633.21',
        '6 7061.02 5844.69 1216.33 115788.52',
        '7 7061.02 5903.13 1157.89 109885.39',
        '8 7061.02 5962.17 1098.85 103923.22',
        '9 7061.02 6021.79 1039.23 97901.43',
        '10 7061.02 6082.01 979.01 91819.42',
        '11 7061.02 6142.83 918.19 85676.59',
        '12 7061.02 6204.25 856.77 79472.34',
        '13 7061.02 6266.30 794.72 73206.04',
        '14 7061.02 6328.96 732.06 66877.08',
        '15 7061.02 6392.25 668.77 60484.83',
        '16 7061.02 6456.17 604.85 54028.66',
        '17 7061.02 6520.73 540.29 47507.93',
        '18 7061.02 6585.94 475.08 40921.99',
        '19 7061.02 6651.80 409.22 34270.19',
        '20 7061.02 6718.32 342.70 27551.87',
        '21 7061.02 6785.50 275.52 20766.37',
        '22 7061.02 6853.36 207.66 13913.01',
        '23 7061.02 6921.89 139.13 6991.12',
        '24 7061.03 6991.12 69.91 0.00',
      ],
    });
  });

  it('Unknown core product is rejected', async () => {
    setEnv('simulated');
    const error = await quote('SIM-NONE').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CoreProductNotFound);
    expect((error as Error).message).toContain('SIM-NONE');
  });

  it('Simulated outage raises core unavailable', async () => {
    setEnv('simulated');
    await expect(quote('SIM-OUTAGE')).rejects.toBeInstanceOf(CoreUnavailable);
  });

  it('Simulated quote is labelled simulated', async () => {
    setEnv(undefined);
    expect((await quote('SIM-PL')).providerMode).toBe('simulated');
  });

  const account = (
    core: CoreBankingClient,
    idempotencyKey: string,
    settlementAccountRef = 'SYN-ACCT-F1-0001',
    valueDate = '2026-01-31',
  ) =>
    core.createLoanAccount({
      idempotencyKey,
      borrowerRef: 'SYN-F1-PRIME',
      coreProductCode: 'SIM-PL',
      principal: money('150000.00'),
      tenorMonths: 24,
      annualRate: money('14.40'),
      settlementAccountRef,
      valueDate,
    });

  it('Creating a loan account is idempotent by key', async () => {
    setEnv('simulated');
    const core = await boot();
    const [first, again, other] = [
      await account(core, 'core-test-1'),
      await account(core, 'core-test-1'),
      await account(core, 'core-test-2'),
    ];
    expect(first.loanReference).toMatch(/^SIM-LN-/);
    expect(first.providerMode).toBe('simulated');
    expect(again).toEqual(first);
    expect(other.loanReference).not.toBe(first.loanReference);
  });

  it("Creating a loan account returns core's schedule", async () => {
    setEnv('simulated');
    const core = await boot();
    const { schedule } = await account(core, 'core-test-schedule');
    const q = await core.quote('SIM-PL', money('150000.00'), 24, money('14.40'));
    expect(schedule.map((l) => l.number)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(
      schedule.every(
        (l) =>
          formatMoney(l.principal) === '6250.00' &&
          formatMoney(l.interest) === '1800.00' &&
          formatMoney(l.total) === '8050.00',
      ),
    ).toBe(true);
    expect(formatMoney(schedule.reduce((sum, l) => sum.plus(l.principal), new Decimal(0)))).toBe(
      '150000.00',
    );
    expect(schedule.map((l) => `${l.principal} ${l.interest} ${l.total}`)).toEqual(
      q.schedule.map((l) => `${l.principal} ${l.interest} ${l.installment}`),
    );
    expect(schedule[0].dueDate).toBe('2026-03-02');
    expect(schedule[23].dueDate).toBe('2028-01-31');
  });

  it('A due date on a weekend rolls to Monday', async () => {
    setEnv('simulated');
    const { schedule } = await account(await boot(), 'core-test-weekend');
    expect(schedule[0].dueDate).toBe('2026-03-02');
  });

  it('A due date on a holiday rolls to the next business day', async () => {
    setEnv('simulated');
    const { schedule } = await account(
      await boot(),
      'core-test-holiday',
      'SYN-ACCT-F1-0001',
      '2026-05-12',
    );
    expect(schedule[0].dueDate).toBe('2026-06-15');
  });

  it('Disbursing is idempotent by key', async () => {
    setEnv('simulated');
    const core = await boot();
    const { loanReference } = await account(core, 'core-test-1');
    const disburse = (idempotencyKey: string) =>
      core.disburse({
        idempotencyKey,
        loanReference,
        amount: money('150000.00'),
        toAccountRef: 'SYN-ACCT-F1-0001',
      });
    const [first, again, other] = [
      await disburse('dsb-test-1'),
      await disburse('dsb-test-1'),
      await disburse('dsb-test-2'),
    ];
    expect(first.disbursementReference).toMatch(/^SIM-DSB-/);
    expect(first.providerMode).toBe('simulated');
    expect(again).toEqual(first);
    expect(other.disbursementReference).not.toBe(first.disbursementReference);
  });

  it('Simulated outage on account creation raises core unavailable', async () => {
    setEnv('simulated');
    await expect(account(await boot(), 'core-test-3', 'SYN-ACCT-OUTAGE')).rejects.toBeInstanceOf(
      CoreUnavailable,
    );
  });
});
