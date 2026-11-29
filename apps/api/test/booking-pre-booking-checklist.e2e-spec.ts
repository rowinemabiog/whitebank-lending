import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Booking } from '../src/booking/booking.entity';
import { EventBus, type DomainEvent } from '../src/common/events';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1 } from '../src/db/seed';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { Agreement, LoanDocument } from '../src/documents/agreement.entity';
import { Application } from '../src/intake/application.entity';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case, type CaseStage } from '../src/workflow/case.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const ACCEPT = { acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'mobile' };
const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
const BORROWER = 'SYN-F1-PRIME';
const LABELS = [
  'Approvals complete',
  'Documents signed',
  'KYC passed',
  'Disbursement account present',
];

const applicationBody = () => ({
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '78000.00',
  applicant: { fullName: 'Synthetic Applicant F1', birthDate: '1988-04-12' },
  disbursementAccountRef: 'SYN-ACCT-F1-0001',
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
});

interface ChecklistBody {
  displayName: string;
  ready: boolean;
  items: { label: string; passed: boolean; detail: string }[];
  booking: unknown;
}

type Tenant = { tenantId: string; channel: string; ops: string };

describe('booking-pre-booking-checklist', () => {
  let app: INestApplication;
  let db: DataSource;
  let shared: Tenant;
  const tenants: string[] = [];
  const submitted: DomainEvent<'BookingSubmitted'>[] = [];

  // Every request counts against the global throttle (100 a minute), so tests share a tenant and poll the database.
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    app.get(EventBus).on('BookingSubmitted', 'test.booking', (e) => submitted.push(e));
    shared = await tenant();
  });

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

  const staffUser = async (tenantId: string, username: string, roles: string[]) => {
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic Maker',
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
    const ops = await staffUser(tenantId, `u-${randomUUID()}`, ['ops']);
    return { tenantId, channel: res.body.access_token as string, ops };
  }

  async function signIn(username: string) {
    const res = await http().post('/v1/auth/sessions').send({ username });
    expect(res.status).toBe(201);
    return res.body.token as string;
  }

  const borrowerPost = (t: Tenant, path: string) =>
    http().post(path).set('Authorization', `Bearer ${t.channel}`).set('X-Customer-Ref', BORROWER);

  const stageOf = async (t: Tenant, applicationId: string) =>
    (await db.getRepository(Case).findOneBy({ tenantId: t.tenantId, applicationId }))?.stage;
  const waitForStage = (t: Tenant, applicationId: string, stage: CaseStage) =>
    waitFor(async () => (await stageOf(t, applicationId)) === stage);

  const f1Accepted = async (t: Tenant = shared) => {
    const res = await borrowerPost(t, '/v1/applications').send(applicationBody());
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
    return applicationId;
  };

  const f1Signed = async (t: Tenant = shared) => {
    const applicationId = await f1Accepted(t);
    expect((await borrowerPost(t, `/v1/applications/${applicationId}/signature`)).status).toBe(201);
    await waitForStage(t, applicationId, 'booking');
    return applicationId;
  };

  const get = (token: string, path: string) => http().get(path).auth(token, { type: 'bearer' });
  const submit = (token: string, applicationId: string, key?: string) => {
    const req = http().post(`/v1/bookings/${applicationId}`).auth(token, { type: 'bearer' });
    return key ? req.set('Idempotency-Key', key) : req;
  };
  const checklist = async (token: string, applicationId: string): Promise<ChecklistBody> => {
    const res = await get(token, `/v1/bookings/${applicationId}/checklist`);
    expect(res.status).toBe(200);
    return res.body as ChecklistBody;
  };
  const readyIds = async (token: string) =>
    ((await get(token, '/v1/bookings/ready')).body as { applicationId: string }[]).map(
      (c) => c.applicationId,
    );
  const submittedFor = (applicationId: string) =>
    submitted.filter((e) => e.payload.applicationId === applicationId);
  const bookingsOf = (applicationId: string) => db.getRepository(Booking).findBy({ applicationId });
  const seededApplication = async (displayName: string) =>
    (await db.getRepository(Case).findOneBy({ tenantId: PHASE1_TENANT, displayName }))!
      .applicationId;

  it('A signed case appears as ready to book', async () => {
    const res = await get(await signIn('ops'), '/v1/bookings/ready');

    expect(res.status).toBe(200);
    const names = (res.body as { displayName: string }[]).map((c) => c.displayName);
    expect(res.body).toContainEqual(
      expect.objectContaining({
        displayName: 'Synthetic Applicant Eleven',
        productName: 'Personal loan',
        amount: '150000.00',
        tenorMonths: 24,
      }),
    );
    expect(names).not.toContain('Synthetic Applicant Three');
  });

  const counterOffered = async (applicationId: string) =>
    db
      .getRepository(Offer)
      .update(
        { tenantId: shared.tenantId, applicationId },
        { amount: money('120000.00'), tenorMonths: 36 },
      );

  it("A ready case shows its accepted counter-offer's terms", async () => {
    const applicationId = await f1Signed();
    await counterOffered(applicationId);

    const res = await get(shared.ops, '/v1/bookings/ready');

    expect(res.status).toBe(200);
    expect(res.body).toContainEqual(
      expect.objectContaining({
        applicationId,
        displayName: 'Synthetic Applicant F1',
        amount: '120000.00',
        tenorMonths: 36,
      }),
    );
  });

  it("A waiting booking shows its accepted counter-offer's terms", async () => {
    const applicationId = await f1Signed();
    await counterOffered(applicationId);
    expect((await submit(shared.ops, applicationId, 'bk-test-1')).status).toBe(201);
    await waitForStage(shared, applicationId, 'pending_checker');

    const res = await get(shared.ops, '/v1/bookings/pending');

    expect(res.status).toBe(200);
    expect(res.body).toContainEqual(
      expect.objectContaining({
        applicationId,
        displayName: 'Synthetic Applicant F1',
        amount: '120000.00',
        tenorMonths: 36,
      }),
    );
  });

  it('A signed case passes every checklist item', async () => {
    const body = await checklist(
      await signIn('ops'),
      await seededApplication('Synthetic Applicant Eleven'),
    );

    expect(body.displayName).toBe('Synthetic Applicant Eleven');
    expect(body.ready).toBe(true);
    expect(body.booking).toBeNull();
    expect(body.items).toEqual([
      { label: LABELS[0], passed: true, detail: '150,000.00 / 24 months' },
      { label: LABELS[1], passed: true, detail: 'Agreement, disclosure, promissory note' },
      { label: LABELS[2], passed: true, detail: 'Passed at decision' },
      { label: LABELS[3], passed: true, detail: 'SYN-ACCT-F1-0001' },
    ]);
  });

  it('An unsigned case fails Documents signed', async () => {
    const applicationId = await f1Accepted();

    const body = await checklist(shared.ops, applicationId);

    expect(body.ready).toBe(false);
    expect(body.items.map((i) => [i.label, i.passed])).toEqual([
      [LABELS[0], true],
      [LABELS[1], false],
      [LABELS[2], true],
      [LABELS[3], true],
    ]);
    expect(body.items[1].detail).toBe('Signatures outstanding');
    expect(await readyIds(shared.ops)).not.toContain(applicationId);
  });

  it('Submitting a ready case moves it to Pending checker', async () => {
    const applicationId = await f1Signed();

    const res = await submit(shared.ops, applicationId, 'bk-test-1');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      applicationId,
      makerName: 'Synthetic Maker',
      idempotencyKey: 'bk-test-1',
    });
    await waitForStage(shared, applicationId, 'pending_checker');
    expect(submittedFor(applicationId)).toEqual([
      expect.objectContaining({
        tenantId: shared.tenantId,
        payload: { applicationId, bookingId: res.body.id, makerName: 'Synthetic Maker' },
      }),
    ]);
    const pending = (await get(shared.ops, '/v1/bookings/pending')).body as {
      applicationId: string;
    }[];
    expect(pending.map((p) => p.applicationId)).toContain(applicationId);
    expect(await readyIds(shared.ops)).not.toContain(applicationId);
  });

  it('Resubmitting with the same key returns the same booking', async () => {
    const applicationId = await f1Signed();
    const first = await submit(shared.ops, applicationId, 'bk-test-1');
    expect(first.status).toBe(201);

    const again = await submit(shared.ops, applicationId, 'bk-test-1');

    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: first.body.id, submittedAt: first.body.submittedAt });
    await settle();
    expect(submittedFor(applicationId)).toHaveLength(1);
  });

  it('A different key after submission is refused', async () => {
    const applicationId = await f1Signed();
    expect((await submit(shared.ops, applicationId, 'bk-test-1')).status).toBe(201);

    const res = await submit(shared.ops, applicationId, 'bk-test-2');

    expectProblem(res, 409);
    expect((await bookingsOf(applicationId)).map((b) => b.idempotencyKey)).toEqual(['bk-test-1']);
    await settle();
    expect(submittedFor(applicationId)).toHaveLength(1);
  });

  it('Submitting without an idempotency key is refused', async () => {
    const applicationId = await f1Signed();

    const res = await submit(shared.ops, applicationId);

    expectProblem(res, 400);
    expect(await bookingsOf(applicationId)).toHaveLength(0);
    await settle();
    expect(submittedFor(applicationId)).toHaveLength(0);
  });

  it('Submitting an unsigned case returns 422 listing the failed items', async () => {
    const applicationId = await f1Accepted();
    const before = await stageOf(shared, applicationId);

    const res = await submit(shared.ops, applicationId, 'bk-test-1');

    expectProblem(res, 422);
    expect(res.body.errors).toEqual(['Documents signed']);
    expect(await bookingsOf(applicationId)).toHaveLength(0);
    await settle();
    expect(submittedFor(applicationId)).toHaveLength(0);
    expect(await stageOf(shared, applicationId)).toBe(before);
  });

  it('The waiting-for-checker list shows maker and key', async () => {
    const applicationId = await f1Signed();
    expect((await submit(shared.ops, applicationId, 'bk-test-1')).status).toBe(201);
    await waitForStage(shared, applicationId, 'pending_checker');

    const res = await get(shared.ops, '/v1/bookings/pending');

    expect(res.status).toBe(200);
    expect(res.body).toContainEqual(
      expect.objectContaining({
        applicationId,
        amount: '150000.00',
        makerName: 'Synthetic Maker',
        idempotencyKey: 'bk-test-1',
      }),
    );
  });

  it('A non-ops role gets 403', async () => {
    const eleven = await seededApplication('Synthetic Applicant Eleven');
    const officer = await signIn('officer');

    const responses = [
      await get(officer, '/v1/bookings/ready'),
      await get(officer, `/v1/bookings/${eleven}/checklist`),
      await submit(officer, eleven, 'bk-test-1'),
      await submit(await signIn('compliance'), eleven, 'bk-test-1'),
    ];

    for (const res of responses) expectProblem(res, 403);
    expect(await bookingsOf(eleven)).toHaveLength(0);
  });

  it("Another tenant's application returns 404", async () => {
    const applicationId = await f1Signed();
    const other = await tenant();

    const responses = [
      await get(other.ops, `/v1/bookings/${applicationId}/checklist`),
      await submit(other.ops, applicationId, 'bk-test-1'),
    ];

    for (const res of responses) expectProblem(res, 404);
    expect(await readyIds(other.ops)).not.toContain(applicationId);
    await settle();
    expect(submittedFor(applicationId)).toHaveLength(0);
  });
});
