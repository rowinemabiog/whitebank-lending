import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus, type DomainEvent } from '../src/common/events';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { Application } from '../src/intake/application.entity';
import { IntakeService } from '../src/intake';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const CUSTOMER = 'SYN-CUST-001';
const TEST_TO_DB_CLOCK_SKEW_MS = 1000;

const validBody = () => ({
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '85000.00',
  applicant: { fullName: 'Synthetic Applicant One', birthDate: '1990-01-01' },
  disbursementAccountRef: 'SYN-ACCT-0001',
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
});

// Every test uses fresh random tenants with their own synthetic PL; the seeded Phase 1 tenant is untouched.
describe('intake-application-submission', () => {
  let app: INestApplication;
  let db: DataSource;
  let tenant: string;
  let otherTenant: string;
  let token: string;
  let events: DomainEvent<'ApplicationSubmitted'>[];

  const http = () => request(app.getHttpServer());

  const addProduct = async (tenantId: string, code: string, version: number) => {
    const { identifiers } = await db.getRepository(LoanProduct).insert({
      tenantId,
      code,
      version,
      name: 'Synthetic personal loan',
      coreProductCode: 'SIM-PL',
      minAmount: money('20000'),
      maxAmount: money('500000'),
      minTenorMonths: 6,
      maxTenorMonths: 36,
      fee: money('1500'),
      autoApprovalLimit: money('300000'),
      automation: 'live',
    });
    await db.getRepository(LoanProductRate).insert(
      ['A', 'B', 'C', 'D', 'E'].map((grade) => ({
        productId: identifiers[0].id as string,
        tenantId,
        grade,
        annualRate: money('14.40'),
      })),
    );
  };

  const channelToken = async (tenantId: string) => {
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
    return res.body.access_token as string;
  };

  const submit = (body: unknown, as = token, customerRef = CUSTOMER) =>
    http()
      .post('/v1/applications')
      .set('Authorization', `Bearer ${as}`)
      .set('X-Customer-Ref', customerRef)
      .send(body as object);

  const read = (id: string, as = token, customerRef = CUSTOMER) =>
    http()
      .get(`/v1/applications/${id}`)
      .set('Authorization', `Bearer ${as}`)
      .set('X-Customer-Ref', customerRef);

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  };

  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const storedCount = (tenantId = tenant) => db.getRepository(Application).countBy({ tenantId });
  const consentCount = async (tenantId = tenant) =>
    Number(
      (
        await db.query(`SELECT count(*) AS n FROM consent_records WHERE tenant_id = $1`, [tenantId])
      )[0].n,
    );

  const expectNothingStored = async () => {
    await flush();
    expect(await storedCount()).toBe(0);
    expect(await consentCount()).toBe(0);
    expect(events).toHaveLength(0);
  };

  beforeEach(async () => {
    tenant = randomUUID();
    otherTenant = randomUUID();
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    events = [];
    app.get(EventBus).on('ApplicationSubmitted', 'test.intake', (e) => {
      if (e.tenantId === tenant || e.tenantId === otherTenant) events.push(e);
    });
    await addProduct(tenant, 'PL', 1);
    token = await channelToken(tenant);
  });

  afterEach(async () => {
    const tenants = [{ tenantId: tenant }, { tenantId: otherTenant }];
    await db.getRepository(Application).delete(tenants);
    await db.getRepository(LoanProduct).delete(tenants);
    await db.getRepository(ChannelClient).delete(tenants);
    await app.close();
  });

  it('Valid submission returns the application', async () => {
    const res = await submit(validBody());
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/v1/applications/${res.body.id}`);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      productCode: 'PL',
      productVersion: 1,
      amount: '150000.00',
      tenorMonths: 24,
      declaredMonthlyIncome: '85000.00',
      applicant: {
        reference: CUSTOMER,
        fullName: 'Synthetic Applicant One',
        birthDate: '1990-01-01',
        coreCustomerId: null,
        coreKycStatus: null,
        coreProviderMode: null,
        fieldsFromCore: [],
      },
      disbursementAccountRef: 'SYN-ACCT-0001',
      channel: 'mobile',
      purpose: null,
      submittedAt: expect.any(String),
      consents: expect.any(Array),
    });
    expect(Number.isNaN(Date.parse(res.body.submittedAt))).toBe(false);
  });

  it('Submission publishes ApplicationSubmitted', async () => {
    const res = await submit(validBody());
    expect(res.status).toBe(201);
    await flush();
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event.tenantId).toBe(tenant);
    expect(event.payload).toEqual({
      applicationId: res.body.id,
      productCode: 'PL',
      productVersion: 1,
      amount: expect.anything(),
      tenorMonths: 24,
      declaredMonthlyIncome: expect.anything(),
      applicantReference: CUSTOMER,
      displayName: 'Synthetic Applicant One',
      birthDate: '1990-01-01',
      channel: 'mobile',
    });
    expect(event.payload.amount.eq(150000)).toBe(true);
    expect(event.payload.declaredMonthlyIncome.eq(85000)).toBe(true);
  });

  it('Amount sent as a JSON number is rejected', async () => {
    const res = await submit({ ...validBody(), amount: 150000 });
    expectProblem(res, 400);
    expect(res.body.errors.join(' ')).toMatch(/amount/);
    await expectNothingStored();
  });

  it('Future birth date is rejected', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const res = await submit({
      ...validBody(),
      applicant: { fullName: 'Synthetic Applicant One', birthDate: tomorrow },
    });
    expectProblem(res, 400);
    expect(res.body.errors.join(' ')).toMatch(/birthDate/);
    await expectNothingStored();
  });

  it('Missing applicant is rejected', async () => {
    const res = await submit({ ...validBody(), applicant: undefined });
    expectProblem(res, 400);
    expect(res.body.errors.join(' ')).toMatch(/applicant/);
    await expectNothingStored();
  });

  it('Year zero birth date is rejected', async () => {
    const res = await submit({
      ...validBody(),
      applicant: { fullName: 'Synthetic Applicant One', birthDate: '0000-01-01' },
    });
    expectProblem(res, 400);
    await expectNothingStored();
  });

  it('Amount outside the product range is rejected', async () => {
    const res = await submit({ ...validBody(), amount: '500000.01' });
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/amount/);
    await expectNothingStored();
  });

  it('Tenor outside the product range is rejected', async () => {
    const res = await submit({ ...validBody(), tenorMonths: 48 });
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/tenorMonths/);
    await expectNothingStored();
  });

  it('Unknown product code is rejected', async () => {
    const res = await submit({ ...validBody(), productCode: 'ZZ' });
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/productCode/);
    await expectNothingStored();
  });

  it("Another tenant's product is not accepted", async () => {
    await addProduct(otherTenant, 'XL', 1);
    const res = await submit({ ...validBody(), productCode: 'XL' });
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/productCode/);
    await expectNothingStored();
    expect(await storedCount(otherTenant)).toBe(0);
  });

  it('Zero declared income is rejected', async () => {
    const res = await submit({ ...validBody(), declaredMonthlyIncome: '0.00' });
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/declaredMonthlyIncome/);
    await expectNothingStored();
  });

  it('Application is pinned to the published version', async () => {
    await addProduct(tenant, 'PL', 2);
    const res = await submit(validBody());
    expect(res.status).toBe(201);
    expect(res.body.productVersion).toBe(2);
    await addProduct(tenant, 'PL', 3);
    const after = await read(res.body.id);
    expect(after.status).toBe(200);
    expect(after.body.productVersion).toBe(2);
  });

  it('Missing credit-check consent is rejected', async () => {
    const body = validBody();
    body.consents = body.consents.filter((c) => c.type !== 'credit_check');
    const res = await submit(body);
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/credit_check/);
    await expectNothingStored();
  });

  it('Duplicate consent type is rejected', async () => {
    const body = validBody();
    body.consents.push({ type: 'terms', termsVersion: 'TC-2026.2' });
    const res = await submit(body);
    expectProblem(res, 400);
    await expectNothingStored();
  });

  it('Stored consent has terms version, time and channel', async () => {
    const before = Date.now();
    const res = await submit({ ...validBody(), channel: 'web' });
    const after = Date.now();
    expect(res.status).toBe(201);
    const { body } = await read(res.body.id);
    expect(body.consents.map((c: { type: string }) => c.type)).toEqual([
      'credit_check',
      'data_processing',
      'terms',
    ]);
    const creditCheck = body.consents[0];
    expect(creditCheck).toMatchObject({ termsVersion: 'CC-2026.1', channel: 'web' });
    const recordedAt = Date.parse(creditCheck.recordedAt);
    expect(recordedAt).toBeGreaterThanOrEqual(before - TEST_TO_DB_CLOCK_SKEW_MS);
    expect(recordedAt).toBeLessThanOrEqual(after + TEST_TO_DB_CLOCK_SKEW_MS);
  });

  it('Borrower reads their application', async () => {
    const created = await submit(validBody());
    const res = await read(created.body.id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(created.body);
  });

  it('Purpose is stored and read back', async () => {
    const res = await submit({ ...validBody(), purpose: '  Debt consolidation  ' });
    expect(res.status).toBe(201);
    expect(res.body.purpose).toBe('Debt consolidation');
    expect((await read(res.body.id)).body.purpose).toBe('Debt consolidation');
  });

  it('Purpose over 200 characters is rejected', async () => {
    const res = await submit({ ...validBody(), purpose: 'x'.repeat(201) });
    expectProblem(res, 400);
    expect(res.body.errors.join(' ')).toMatch(/purpose/);
    await expectNothingStored();
  });

  it("Another tenant's client gets 404", async () => {
    const created = await submit(validBody());
    const otherToken = await channelToken(otherTenant);
    expectProblem(await read(created.body.id, otherToken), 404);
  });

  it('Another borrower gets 404', async () => {
    const created = await submit(validBody());
    expectProblem(await read(created.body.id, token, 'SYN-CUST-002'), 404);
  });

  it('Application is read in-process by its tenant only', async () => {
    const created = await submit(validBody());
    const intake = app.get(IntakeService);
    const own = await intake.get(tenant, created.body.id);
    expect(own?.id).toBe(created.body.id);
    expect(own?.consents).toHaveLength(3);
    expect(await intake.get(otherTenant, created.body.id)).toBeNull();
  });
});
