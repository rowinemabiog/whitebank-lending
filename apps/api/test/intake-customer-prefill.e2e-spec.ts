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
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const CUSTOMER = 'SYN-CUST-001';

const validBody = (overrides: Record<string, unknown> = {}) => ({
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '85000.00',
  applicant: { fullName: 'Synthetic Prime Borrower', birthDate: '1988-04-12' },
  disbursementAccountRef: 'SYN-ACCT-F1-0001',
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
  ...overrides,
});

describe('intake-customer-prefill', () => {
  let app: INestApplication;
  let db: DataSource;
  let tenant: string;
  let otherTenant: string;
  let token: string;
  let events: DomainEvent<'ApplicationSubmitted'>[];

  const http = () => request(app.getHttpServer());

  const addProduct = async (tenantId: string) => {
    const { identifiers } = await db.getRepository(LoanProduct).insert({
      tenantId,
      code: 'PL',
      version: 1,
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

  const prefill = (cif: string) =>
    http()
      .get(`/v1/customers/${cif}/prefill`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', CUSTOMER);

  const staffPrefill = async (roles: string[], cif: string) => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId: tenant,
      username,
      displayName: 'Synthetic Staff One',
      title: 'Synthetic title',
      unit: 'Synthetic unit',
      roles,
    });
    const session = await http().post('/v1/auth/sessions').send({ username });
    return http()
      .get(`/v1/customers/${cif}/prefill`)
      .auth(session.body.token as string, { type: 'bearer' });
  };

  const submit = (body: unknown) =>
    http()
      .post('/v1/applications')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', CUSTOMER)
      .send(body as object);

  const read = (id: string, as = token) =>
    http()
      .get(`/v1/applications/${id}`)
      .set('Authorization', `Bearer ${as}`)
      .set('X-Customer-Ref', CUSTOMER);

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  };

  const expectNothingStored = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    expect(await db.getRepository(Application).countBy({ tenantId: tenant })).toBe(0);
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
    app.get(EventBus).on('ApplicationSubmitted', 'test.prefill', (e) => {
      if (e.tenantId === tenant || e.tenantId === otherTenant) events.push(e);
    });
    await addProduct(tenant);
    token = await channelToken(tenant);
  });

  afterEach(async () => {
    const tenants = [{ tenantId: tenant }, { tenantId: otherTenant }];
    await db.getRepository(Application).delete(tenants);
    await db.getRepository(LoanProduct).delete(tenants);
    await db.getRepository(ChannelClient).delete(tenants);
    await db.getRepository(StaffUser).delete(tenants);
    await app.close();
  });

  it('Known CIF returns the profile labelled simulated', async () => {
    const res = await prefill('SYN-F1-PRIME');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      providerMode: 'simulated',
      cif: 'SYN-F1-PRIME',
      fullName: 'Synthetic Prime Borrower',
      birthDate: '1988-04-12',
      kycStatus: 'verified',
      depositAccounts: [
        { accountRef: 'SYN-ACCT-F1-0001', type: 'savings' },
        { accountRef: 'SYN-ACCT-F1-0002', type: 'current' },
      ],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/balance/i);
  });

  it('Unknown CIF returns 404', async () => {
    expectProblem(await prefill('SYN-NOT-A-CUSTOMER'), 404);
  });

  it('Malformed CIF is rejected', async () => {
    expectProblem(await prefill('SYN%20F1%3B'), 400);
  });

  it('Pre-fill during a core outage returns 503', async () => {
    expectProblem(await prefill('SYN-OUTAGE'), 503);
  });

  it('Submission with a CIF during a core outage returns 503', async () => {
    expectProblem(await submit(validBody({ cif: 'SYN-OUTAGE' })), 503);
    await expectNothingStored();
  });

  it('Application with a CIF stores the core link', async () => {
    const res = await submit(validBody({ cif: 'SYN-F1-PRIME' }));
    expect(res.status).toBe(201);
    const link = {
      coreCustomerId: 'SYN-F1-PRIME',
      coreKycStatus: 'verified',
      coreProviderMode: 'simulated',
      fieldsFromCore: ['fullName', 'birthDate', 'disbursementAccountRef'],
    };
    expect(res.body.applicant).toMatchObject(link);
    const readBack = await read(res.body.id);
    expect(readBack.status).toBe(200);
    expect(readBack.body.applicant).toMatchObject(link);
  });

  it('A field the borrower changed is not marked as from core', async () => {
    const res = await submit(
      validBody({
        cif: 'SYN-F1-PRIME',
        applicant: { fullName: 'Synthetic Prime B. Borrower', birthDate: '1988-04-12' },
        disbursementAccountRef: 'SYN-ACCT-0001',
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.applicant.coreCustomerId).toBe('SYN-F1-PRIME');
    expect(res.body.applicant.fieldsFromCore).toEqual(['birthDate']);
  });

  it('Unknown CIF on submission is rejected', async () => {
    const res = await submit(validBody({ cif: 'SYN-NOT-A-CUSTOMER' }));
    expectProblem(res, 422);
    expect(res.body.detail).toBe('cif SYN-NOT-A-CUSTOMER is not a known core customer');
    await expectNothingStored();
  });

  it('New-to-bank application without a CIF is unchanged', async () => {
    const res = await submit(validBody());
    expect(res.status).toBe(201);
    const none = {
      coreCustomerId: null,
      coreKycStatus: null,
      coreProviderMode: null,
      fieldsFromCore: [],
    };
    expect(res.body.applicant).toMatchObject(none);
    expect((await read(res.body.id)).body.applicant).toMatchObject(none);
  });

  it("Another tenant's client cannot read the core link", async () => {
    const res = await submit(validBody({ cif: 'SYN-F1-PRIME' }));
    expect(res.status).toBe(201);
    const otherToken = await channelToken(otherTenant);
    expectProblem(await read(res.body.id, otherToken), 404);
  });

  it("Officer reads the thin-file customer's pre-fill", async () => {
    const res = await staffPrefill(['officer'], 'SYN-F2-THIN');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      providerMode: 'simulated',
      cif: 'SYN-F2-THIN',
      fullName: 'Synthetic Thin-File Borrower',
      birthDate: '1999-03-08',
      kycStatus: 'verified',
      depositAccounts: [{ accountRef: 'SYN-ACCT-F2-0001', type: 'savings' }],
    });
  });

  it('Approver cannot read a pre-fill', async () => {
    expectProblem(await staffPrefill(['approver'], 'SYN-F1-PRIME'), 403);
  });

  it('Compliance reads a pre-fill', async () => {
    const res = await staffPrefill(['compliance'], 'SYN-F1-PRIME');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      providerMode: 'simulated',
      fullName: 'Synthetic Prime Borrower',
    });
  });
});
