import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { seedDemoData } from '../src/db/seed';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { ProductsService } from '../src/products';

const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
const CHANNEL_SECRET = 'synthetic-channel-secret-32chars';

const SEEDED_PL = {
  code: 'PL',
  version: 1,
  name: 'Personal loan',
  coreProductCode: 'SIM-PL',
  minAmount: '20000.00',
  maxAmount: '500000.00',
  minTenorMonths: 6,
  maxTenorMonths: 36,
  fee: '1500.00',
  autoApprovalLimit: '300000.00',
  automation: 'live',
  rates: [
    { grade: 'A', annualRate: '14.40' },
    { grade: 'B', annualRate: '16.80' },
    { grade: 'C', annualRate: '19.20' },
    { grade: 'D', annualRate: '21.60' },
    { grade: 'E', annualRate: '24.00' },
  ],
};

const STAFF_ONLY = ['coreProductCode', 'autoApprovalLimit', 'automation'];
const CHANNEL_PL = Object.fromEntries(
  Object.entries(SEEDED_PL).filter(([k]) => !STAFF_ONLY.includes(k)),
);

// The Phase 1 tenant keeps its seeded PL alone; every other product goes into a fresh random tenant.
describe('products-loan-products', () => {
  let app: INestApplication;
  let db: DataSource;
  let otherTenant: string;
  let phase1Token: string;
  let channelClients: string[];

  const signIn = async (username: string) =>
    (await request(app.getHttpServer()).post('/v1/auth/sessions').send({ username })).body
      .token as string;

  beforeEach(async () => {
    otherTenant = randomUUID();
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    phase1Token = await signIn('officer');
    channelClients = [];
  });

  afterEach(async () => {
    await db.getRepository(LoanProduct).delete({ tenantId: otherTenant });
    await db.getRepository(StaffUser).delete({ tenantId: otherTenant });
    if (channelClients.length) await db.getRepository(ChannelClient).delete(channelClients);
    await app.close();
  });

  const addProduct = async (tenantId: string, code: string, version: number, rateA: string) => {
    const { identifiers } = await db.getRepository(LoanProduct).insert({
      tenantId,
      code,
      version,
      name: 'Synthetic product',
      coreProductCode: 'SIM-PL',
      minAmount: money('10000'),
      maxAmount: money('100000'),
      minTenorMonths: 6,
      maxTenorMonths: 24,
      fee: money('500'),
      autoApprovalLimit: money('50000'),
      automation: 'off',
    });
    await db.getRepository(LoanProductRate).insert(
      ['A', 'B', 'C', 'D', 'E'].map((grade) => ({
        productId: identifiers[0].id as string,
        tenantId,
        grade,
        annualRate: money(grade === 'A' ? rateA : '20'),
      })),
    );
  };

  const otherTenantToken = async () => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId: otherTenant,
      username,
      displayName: 'Synthetic user',
      title: 'Loan officer',
      unit: 'Synthetic branch',
      roles: ['officer'],
    });
    return signIn(username);
  };

  const channelToken = async (tenantId = PHASE1_TENANT) => {
    const clientId = `app-${randomUUID()}`;
    const { identifiers } = await db
      .getRepository(ChannelClient)
      .insert({ tenantId, clientId, secretHash: hashToken(CHANNEL_SECRET) });
    channelClients.push(identifiers[0].id as string);
    const res = await request(app.getHttpServer())
      .post('/v1/oauth/token')
      .auth(clientId, CHANNEL_SECRET)
      .type('form')
      .send({ grant_type: 'client_credentials' });
    expect(res.status).toBe(200);
    return res.body.access_token as string;
  };

  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(path);
    return token ? req.auth(token, { type: 'bearer' }) : req;
  };

  const getAsChannel = async (path: string, tenantId?: string) =>
    get(path, await channelToken(tenantId)).set('X-Customer-Ref', 'CUST-0001');

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  it('Product list returns the seeded personal loan', async () => {
    const res = await get('/v1/products', phase1Token);
    expect(res.status).toBe(200);
    expect(res.body).toContainEqual(SEEDED_PL);
  });

  it("Another tenant's products are never listed", async () => {
    await addProduct(otherTenant, 'XL', 1, '15');
    const res = await get('/v1/products', phase1Token);
    expect(res.status).toBe(200);
    expect(res.body.map((p: { code: string }) => p.code)).toEqual(['PL']);
  });

  it('Unauthenticated product request is refused', async () => {
    expectProblem(await get('/v1/products'), 401);
    expectProblem(await get('/v1/products/PL'), 401);
  });

  it('Product is read by code', async () => {
    const one = await get('/v1/products/PL', phase1Token);
    const list = await get('/v1/products', phase1Token);
    expect(one.status).toBe(200);
    expect(one.body).toEqual(SEEDED_PL);
    expect(list.body.find((p: { code: string }) => p.code === 'PL')).toEqual(one.body);
  });

  it('Unknown product code returns 404', async () => {
    expectProblem(await get('/v1/products/ZZ', phase1Token), 404);
  });

  it("Another tenant's product code returns 404", async () => {
    await addProduct(otherTenant, 'XL', 1, '15');
    expectProblem(await get('/v1/products/XL', phase1Token), 404);
  });

  it('Newer version becomes the published version', async () => {
    await addProduct(otherTenant, 'PL', 1, '14.40');
    await addProduct(otherTenant, 'PL', 2, '13.875');
    const token = await otherTenantToken();
    const one = await get('/v1/products/PL', token);
    expect(one.status).toBe(200);
    expect(one.body).toMatchObject({ code: 'PL', version: 2 });
    // A rate with more than 2 decimals keeps them; 2-decimal rates still show 2 ("20.00").
    expect(one.body.rates.slice(0, 2)).toEqual([
      { grade: 'A', annualRate: '13.875' },
      { grade: 'B', annualRate: '20.00' },
    ]);
    const list = await get('/v1/products', token);
    expect(list.body.map((p: { code: string; version: number }) => [p.code, p.version])).toEqual([
      ['PL', 2],
    ]);
  });

  it('Pinned version stays readable after a newer version is published', async () => {
    await addProduct(otherTenant, 'PL', 1, '14.40');
    await addProduct(otherTenant, 'PL', 2, '13.90');
    const pinned = await app.get(ProductsService).getVersion(otherTenant, 'PL', 1);
    expect(pinned?.version).toBe(1);
    expect(pinned?.rates.find((r) => r.grade === 'A')?.annualRate.toFixed(2)).toBe('14.40');
  });

  it('Demo seed runs again without duplicates', async () => {
    await seedDemoData(db);
    const res = await get('/v1/products', phase1Token);
    expect(res.body.filter((p: { code: string }) => p.code === 'PL')).toEqual([SEEDED_PL]);
    expect(
      await db.getRepository(LoanProduct).countBy({ tenantId: PHASE1_TENANT, code: 'PL' }),
    ).toBe(1);
  });

  it('Demo seed is refused in production', async () => {
    const before = await db.getRepository(LoanProduct).count();
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(seedDemoData(db)).rejects.toThrow('Demo seed is refused in production');
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
    expect(await db.getRepository(LoanProduct).count()).toBe(before);
  });

  it("Another tenant's pinned version is not returned", async () => {
    await addProduct(otherTenant, 'XL', 1, '15');
    expect(await app.get(ProductsService).getVersion(PHASE1_TENANT, 'XL', 1)).toBeNull();
  });

  it("Channel client lists only its tenant's products", async () => {
    await addProduct(otherTenant, 'XL', 1, '15');
    const res = await getAsChannel('/v1/products');
    expect(res.status).toBe(200);
    expect(res.body.map((p: { code: string }) => p.code)).not.toContain('XL');
    expect(res.body.find((p: { code: string }) => p.code === 'PL')).toEqual(CHANNEL_PL);
  });

  it('Channel client reads a product by code', async () => {
    const res = await getAsChannel('/v1/products/PL');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(CHANNEL_PL);
  });

  it("Another tenant's client gets 404 for a product code it does not have", async () => {
    expectProblem(await getAsChannel('/v1/products/PL', otherTenant), 404);
  });

  it('Channel product request without customer reference is refused', async () => {
    expectProblem(await get('/v1/products', await channelToken()), 400);
  });
});
