import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Booking } from '../src/booking/booking.entity';
import { RepaymentScheduleLine } from '../src/booking/repayment-schedule-line.entity';
import { EventBus, type DomainEvent } from '../src/common/events';
import { Decimal, formatAmount, money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1 } from '../src/db/seed';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { Agreement, LoanDocument } from '../src/documents/agreement.entity';
import { Application } from '../src/intake/application.entity';
import { CoreBankingClient } from '../src/integration-hub';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case, type CaseStage } from '../src/workflow/case.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const ACCEPT = { acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'mobile' };
const BORROWER = 'SYN-F1-PRIME';

const applicationBody = (disbursementAccountRef: string) => ({
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '78000.00',
  applicant: { fullName: 'Synthetic Applicant F1', birthDate: '1988-04-12' },
  disbursementAccountRef,
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
});

type Tenant = { tenantId: string; channel: string; maker: string; checker: string };

describe('booking-core-booking', () => {
  let app: INestApplication;
  let db: DataSource;
  let shared: Tenant;
  const tenants: string[] = [];
  const booked: DomainEvent<'LoanBooked'>[] = [];

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    app.get(EventBus).on('LoanBooked', 'test.booking', (e) => booked.push(e));
    shared = await tenant();
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "loan_documents" DISABLE TRIGGER "loan_documents_immutable"');
      await tx.getRepository(LoanDocument).delete(where);
      await tx.query('ALTER TABLE "loan_documents" ENABLE TRIGGER "loan_documents_immutable"');
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    for (const entity of [
      RepaymentScheduleLine,
      Booking,
      Agreement,
      Offer,
      RuleSet,
      Application,
      LoanProduct,
      Case,
      ChannelClient,
      StaffUser,
    ])
      await db.getRepository(entity).delete(where);
    await app.close();
  });

  const waitFor = async <T>(get: () => Promise<T> | T): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };
  const settle = () => new Promise((r) => setTimeout(r, 500));

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.type).toBe('application/problem+json');
  };

  async function signIn(username: string) {
    const res = await http().post('/v1/auth/sessions').send({ username });
    expect(res.status).toBe(201);
    return res.body.token as string;
  }

  const staffUser = async (
    tenantId: string,
    roles: string[],
    displayName = 'Synthetic Checker',
  ) => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName,
      title: 'Loan operations',
      unit: 'Synthetic operations',
      roles,
    });
    return signIn(username);
  };

  async function tenant(): Promise<Tenant> {
    const tenantId = randomUUID();
    tenants.push(tenantId);
    const { identifiers } = await db.getRepository(LoanProduct).insert({
      tenantId,
      code: 'PL',
      version: 1,
      name: 'Personal loan',
      coreProductCode: 'SIM-PL',
      minAmount: money('20000.00'),
      maxAmount: money('500000.00'),
      minTenorMonths: 6,
      maxTenorMonths: 36,
      fee: money('1500.00'),
      autoApprovalLimit: money('300000.00'),
      automation: 'live',
    });
    await db.getRepository(LoanProductRate).insert(
      Object.entries(PL_V1_RATES).map(([grade, rate]) => ({
        productId: identifiers[0].id as string,
        tenantId,
        grade,
        annualRate: money(rate),
      })),
    );
    await db
      .getRepository(RuleSet)
      .insert({ tenantId, productCode: 'PL', version: 1, parameters: PL_RULE_SET_V1 });
    const clientId = `app-${randomUUID()}`;
    await db
      .getRepository(ChannelClient)
      .insert({ tenantId, clientId, secretHash: hashToken(SECRET) });
    const res = await http()
      .post('/v1/oauth/token')
      .auth(clientId, SECRET)
      .type('form')
      .send({ grant_type: 'client_credentials' });
    expect(res.status).toBe(200);
    return {
      tenantId,
      channel: res.body.access_token as string,
      maker: await staffUser(tenantId, ['ops'], 'Synthetic Maker'),
      checker: await staffUser(tenantId, ['ops', 'opssup']),
    };
  }

  const borrowerPost = (t: Tenant, path: string) =>
    http().post(path).set('Authorization', `Bearer ${t.channel}`).set('X-Customer-Ref', BORROWER);

  const stageOf = async (t: Tenant, applicationId: string) =>
    (await db.getRepository(Case).findOneBy({ tenantId: t.tenantId, applicationId }))?.stage;
  const waitForStage = (t: Tenant, applicationId: string, stage: CaseStage) =>
    waitFor(async () => (await stageOf(t, applicationId)) === stage);

  const f1Signed = async (t: Tenant = shared, account = 'SYN-ACCT-F1-0001') => {
    const res = await borrowerPost(t, '/v1/applications').send(applicationBody(account));
    expect(res.status).toBe(201);
    const applicationId = res.body.id as string;
    await waitFor(
      async () =>
        (await db.getRepository(Offer).findOneBy({ tenantId: t.tenantId, applicationId }))
          ?.installment,
    );
    await waitForStage(t, applicationId, 'offer');
    expect(
      (await borrowerPost(t, `/v1/applications/${applicationId}/offer/acceptance`).send(ACCEPT))
        .status,
    ).toBe(201);
    await waitFor(
      async () =>
        (await db.getRepository(Agreement).findOneBy({ tenantId: t.tenantId, applicationId }))
          ?.envelopeId,
    );
    expect((await borrowerPost(t, `/v1/applications/${applicationId}/signature`)).status).toBe(201);
    await waitForStage(t, applicationId, 'booking');
    return applicationId;
  };

  const submitted = async (t: Tenant = shared, account?: string, maker = t.maker) => {
    const applicationId = await f1Signed(t, account);
    const res = await http()
      .post(`/v1/bookings/${applicationId}`)
      .auth(maker, { type: 'bearer' })
      .set('Idempotency-Key', 'bk-test-1');
    expect(res.status).toBe(201);
    await waitForStage(t, applicationId, 'pending_checker');
    return applicationId;
  };

  const approve = (token: string, applicationId: string) =>
    http().post(`/v1/bookings/${applicationId}/approval`).auth(token, { type: 'bearer' });
  const get = (token: string, path: string) => http().get(path).auth(token, { type: 'bearer' });
  const bookingOf = async (applicationId: string) =>
    (await db.getRepository(Booking).findOneBy({ applicationId }))!;
  const bookedFor = (applicationId: string) =>
    booked.filter((e) => e.payload.applicationId === applicationId);
  const linesOf = async (applicationId: string) =>
    db
      .getRepository(RepaymentScheduleLine)
      .countBy({ bookingId: (await bookingOf(applicationId)).id });
  const expectNotBooked = async (applicationId: string) => {
    expect((await bookingOf(applicationId)).coreLoanReference).toBeNull();
    expect(await linesOf(applicationId)).toBe(0);
    await settle();
    expect(bookedFor(applicationId)).toHaveLength(0);
  };

  it('Approving a pending booking books the loan in core and disburses', async () => {
    const applicationId = await submitted();
    const core = app.get(CoreBankingClient);
    const createLoanAccount = jest.spyOn(core, 'createLoanAccount');
    const disburse = jest.spyOn(core, 'disburse');
    const offer = (await db
      .getRepository(Offer)
      .findOneBy({ tenantId: shared.tenantId, applicationId }))!;

    const res = await approve(shared.checker, applicationId);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      applicationId,
      checkerName: 'Synthetic Checker',
      coreLoanReference: expect.stringMatching(/^SIM-LN-/),
      disbursementReference: expect.stringMatching(/^SIM-DSB-/),
      providerMode: 'simulated',
    });
    expect(createLoanAccount).toHaveBeenCalledTimes(1);
    const [terms] = createLoanAccount.mock.calls[0];
    expect(terms).toMatchObject({
      coreProductCode: offer.coreProductCode,
      tenorMonths: 24,
      settlementAccountRef: 'SYN-ACCT-F1-0001',
    });
    expect(terms.principal.toFixed(2)).toBe('150000.00');
    expect(terms.annualRate.eq(offer.annualRate)).toBe(true);
    expect(disburse).toHaveBeenCalledTimes(1);
    const [payout] = disburse.mock.calls[0];
    expect(payout).toMatchObject({
      loanReference: res.body.coreLoanReference,
      toAccountRef: 'SYN-ACCT-F1-0001',
    });
    expect(payout.amount.toFixed(2)).toBe('150000.00');
    await waitForStage(shared, applicationId, 'disbursed');
    expect(bookedFor(applicationId)).toEqual([
      expect.objectContaining({
        tenantId: shared.tenantId,
        payload: {
          applicationId,
          bookingId: res.body.id,
          coreLoanReference: res.body.coreLoanReference,
          checkerName: 'Synthetic Checker',
        },
      }),
    ]);
    const pending = (await get(shared.checker, '/v1/bookings/pending')).body as {
      applicationId: string;
    }[];
    expect(pending.map((p) => p.applicationId)).not.toContain(applicationId);
    const checklist = await get(shared.checker, `/v1/bookings/${applicationId}/checklist`);
    expect(checklist.body.booking).toEqual(res.body);
  });

  it('The booked event names the checker', async () => {
    const applicationId = await submitted();

    const res = await approve(shared.checker, applicationId);

    expect(res.status).toBe(201);
    await waitFor(() => bookedFor(applicationId).length > 0);
    expect(bookedFor(applicationId)).toEqual([
      expect.objectContaining({
        tenantId: shared.tenantId,
        payload: {
          applicationId,
          bookingId: res.body.id,
          coreLoanReference: res.body.coreLoanReference,
          checkerName: 'Synthetic Checker',
        },
      }),
    ]);
  });

  it('The maker approving their own booking gets 403', async () => {
    const supervisorMaker = await staffUser(shared.tenantId, ['ops', 'opssup']);
    const applicationId = await submitted(shared, undefined, supervisorMaker);

    const res = await approve(supervisorMaker, applicationId);

    expectProblem(res, 403);
    await expectNotBooked(applicationId);
    expect(await stageOf(shared, applicationId)).toBe('pending_checker');
  });

  it('A non-supervisor ops user gets 403', async () => {
    const applicationId = await submitted();
    const opsOnly = await staffUser(shared.tenantId, ['ops']);
    const compliance = await staffUser(shared.tenantId, ['compliance']);

    expectProblem(await approve(opsOnly, applicationId), 403);
    expectProblem(await approve(compliance, applicationId), 403);
    await expectNotBooked(applicationId);
  });

  it("Another tenant's booking returns 404", async () => {
    const applicationId = await submitted();
    const otherTenantId = randomUUID();
    tenants.push(otherTenantId);
    const outsider = await staffUser(otherTenantId, ['ops', 'opssup']);

    expectProblem(await approve(outsider, applicationId), 404);
    await expectNotBooked(applicationId);
  });

  it('A second approval returns the same booking without booking again', async () => {
    const applicationId = await submitted();
    const first = await approve(shared.checker, applicationId);
    expect(first.status).toBe(201);
    const core = app.get(CoreBankingClient);
    const createLoanAccount = jest.spyOn(core, 'createLoanAccount');
    const disburse = jest.spyOn(core, 'disburse');

    const again = await approve(shared.checker, applicationId);

    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      coreLoanReference: first.body.coreLoanReference,
      disbursementReference: first.body.disbursementReference,
      bookedAt: first.body.bookedAt,
      schedule: first.body.schedule,
    });
    expect(again.body.schedule).toHaveLength(24);
    expect(createLoanAccount).not.toHaveBeenCalled();
    expect(disburse).not.toHaveBeenCalled();
    await settle();
    expect(bookedFor(applicationId)).toHaveLength(1);
  });

  it('Concurrent approvals book exactly once', async () => {
    const applicationId = await submitted();
    const second = await staffUser(shared.tenantId, ['ops', 'opssup']);
    const core = app.get(CoreBankingClient);
    const create = core.createLoanAccount.bind(core);
    let arrived = 0;
    let release!: () => void;
    const bothInCore = new Promise<void>((r) => (release = r));
    const createLoanAccount = jest
      .spyOn(core, 'createLoanAccount')
      .mockImplementation(async (req) => {
        if (++arrived === 2) release();
        await bothInCore;
        return create(req);
      });

    const responses = await Promise.all([
      approve(shared.checker, applicationId),
      approve(second, applicationId),
    ]);

    expect(createLoanAccount).toHaveBeenCalledTimes(2);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 201]);
    const [a, b] = responses.map((r) => r.body as Record<string, string>);
    expect(a.coreLoanReference).toBe(b.coreLoanReference);
    expect(a.disbursementReference).toBe(b.disbursementReference);
    expect(a.schedule).toEqual(b.schedule);
    await settle();
    expect(bookedFor(applicationId)).toHaveLength(1);
    expect(await linesOf(applicationId)).toBe(24);
  });

  it('Approving an unsubmitted application is refused', async () => {
    const applicationId = await f1Signed();

    const res = await approve(shared.checker, applicationId);

    expectProblem(res, 409);
    expect(await db.getRepository(Booking).findOneBy({ applicationId })).toBeNull();
    await settle();
    expect(bookedFor(applicationId)).toHaveLength(0);
    expect(await stageOf(shared, applicationId)).toBe('booking');
  });

  it('A checklist that fails at approval blocks booking', async () => {
    const applicationId = await submitted();
    await db
      .getRepository(Application)
      .update({ tenantId: shared.tenantId, id: applicationId }, { disbursementAccountRef: '' });

    const res = await approve(shared.checker, applicationId);

    expectProblem(res, 422);
    expect(res.body.errors).toEqual(['Disbursement account present']);
    await expectNotBooked(applicationId);
    expect(await stageOf(shared, applicationId)).toBe('pending_checker');
  });

  it('A core outage leaves the booking in Pending checker', async () => {
    const applicationId = await submitted(shared, 'SYN-ACCT-OUTAGE');

    const res = await approve(shared.checker, applicationId);

    expectProblem(res, 503);
    const booking = await bookingOf(applicationId);
    expect(booking.disbursementReference).toBeNull();
    await expectNotBooked(applicationId);
    expect(await stageOf(shared, applicationId)).toBe('pending_checker');

    await db
      .getRepository(Application)
      .update(
        { tenantId: shared.tenantId, id: applicationId },
        { disbursementAccountRef: 'SYN-ACCT-F1-0001' },
      );
    const retried = await approve(shared.checker, applicationId);
    expect(retried.status).toBe(201);
    expect(retried.body.schedule).toHaveLength(24);
    expect(await linesOf(applicationId)).toBe(24);
  });

  type Line = {
    number: number;
    dueDate: string;
    principal: string;
    interest: string;
    total: string;
  };
  const sum = (lines: Line[], key: 'principal' | 'interest' | 'total') =>
    lines.reduce((acc, l) => acc.plus(l[key]), new Decimal(0)).toFixed(2);

  it('The stored schedule reconciles with the offer and the signed disclosure', async () => {
    const applicationId = await submitted();

    const res = await approve(shared.checker, applicationId);

    expect(res.status).toBe(201);
    const schedule = res.body.schedule as Line[];
    expect(schedule.map((l) => l.number)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(schedule.every((l, i) => i === 0 || l.dueDate > schedule[i - 1].dueDate)).toBe(true);
    const offer = (await db
      .getRepository(Offer)
      .findOneBy({ tenantId: shared.tenantId, applicationId }))!;
    expect(sum(schedule, 'principal')).toBe('150000.00');
    expect(sum(schedule, 'interest')).toBe(offer.totalInterest!.toFixed(2));
    expect(sum(schedule, 'total')).toBe(offer.totalRepayable!.toFixed(2));
    const agreement = (await db
      .getRepository(Agreement)
      .findOneBy({ tenantId: shared.tenantId, applicationId }))!;
    expect(agreement.signedAt).not.toBeNull();
    const disclosure = (await db.getRepository(LoanDocument).findOneBy({
      tenantId: shared.tenantId,
      agreementId: agreement.id,
      kind: 'disclosure_statement',
    }))!;
    for (const l of schedule)
      expect(disclosure.content).toContain(
        `<tr><td>${l.number}</td><td>${formatAmount(money(l.total))}</td><td>${formatAmount(money(l.principal))}</td><td>${formatAmount(money(l.interest))}</td>`,
      );
  });

  const read = (token: string, applicationId: string) =>
    get(token, `/v1/bookings/${applicationId}`);

  it("A loan officer reads a booked loan's schedule", async () => {
    const applicationId = await submitted();
    expect((await approve(shared.checker, applicationId)).status).toBe(201);
    const officer = await staffUser(shared.tenantId, ['officer']);

    const res = await read(officer, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      coreLoanReference: expect.stringMatching(/^SIM-LN-/),
      providerMode: 'simulated',
      amount: '150000.00',
      disbursementAccountRef: 'SYN-ACCT-F1-0001',
    });
    expect(res.body.schedule).toHaveLength(24);
    for (const l of res.body.schedule as Line[])
      expect(l).toEqual({
        number: expect.any(Number),
        dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        principal: expect.any(String),
        interest: expect.any(String),
        total: expect.any(String),
      });
  });

  it('A submitted, unbooked booking has an empty schedule', async () => {
    const applicationId = await submitted();

    const res = await read(shared.maker, applicationId);

    expect(res.status).toBe(200);
    expect(res.body.coreLoanReference).toBeNull();
    expect(res.body.schedule).toEqual([]);
  });

  it('Reading a booking needs a case or booking role', async () => {
    const applicationId = await submitted();
    expect((await approve(shared.checker, applicationId)).status).toBe(201);
    const collections = await staffUser(shared.tenantId, ['collections']);

    expectProblem(await read(collections, applicationId), 403);
  });

  it("Another tenant's booking is not visible", async () => {
    const applicationId = await submitted();
    expect((await approve(shared.checker, applicationId)).status).toBe(201);
    const otherTenantId = randomUUID();
    tenants.push(otherTenantId);
    const outsider = await staffUser(otherTenantId, ['officer']);
    const insider = await staffUser(shared.tenantId, ['officer']);

    expectProblem(await read(outsider, applicationId), 404);
    expect((await read(insider, applicationId)).status).toBe(200);
  });
});
