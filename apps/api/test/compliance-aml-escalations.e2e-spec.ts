import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus, type DomainEvents } from '../src/common/events';
import { money } from '../src/common/money';
import { AmlEscalation } from '../src/compliance/aml-escalation.entity';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1, seedDemoData } from '../src/db/seed';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct } from '../src/products/loan-product.entity';
import { Case } from '../src/workflow/case.entity';

const SIX = 'Synthetic Applicant Six';
const SEVEN = 'Synthetic Applicant Seven';
const LIST = '/v1/compliance/aml-escalations';
const review = (id: string) => `${LIST}/${id}/review`;

interface EscalationBody {
  id: string;
  applicationId: string;
  displayName: string;
  listType: string;
  matches: { listName: string; summary: string }[];
  status: 'open' | 'exported';
  openedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

describe('compliance-aml-escalations', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  const tenants: string[] = [];

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    await db.getRepository(AmlEscalation).delete(where);
    await db.getRepository(Case).delete(where);
    await db.getRepository(RuleSet).delete(where);
    await db.getRepository(LoanProduct).delete(where);
    await db.getRepository(StaffUser).delete(where);
    await seedDemoData(db);
    await app.close();
  });

  const signIn = async (username: string) =>
    (await request(app.getHttpServer()).post('/v1/auth/sessions').send({ username })).body
      .token as string;

  const newTenant = () => {
    const tenantId = randomUUID();
    tenants.push(tenantId);
    return tenantId;
  };

  const complianceOf = async (tenantId: string) => {
    const username = `u-${randomUUID()}`;
    const displayName = `Synthetic user ${username}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName,
      title: 'Compliance',
      unit: 'Synthetic compliance',
      roles: ['compliance'],
    });
    return { displayName, token: await signIn(username) };
  };

  const list = (token?: string) => {
    const req = request(app.getHttpServer()).get(LIST);
    return token ? req.auth(token, { type: 'bearer' }) : req;
  };
  const listed = async (token: string) => (await list(token)).body as EscalationBody[];
  const post = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).post(path);
    return token ? req.auth(token, { type: 'bearer' }) : req;
  };

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  const waitFor = async <T>(get: () => Promise<T> | T): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };
  const settle = () => new Promise((r) => setTimeout(r, 300));

  const match = (
    tenantId: string,
    over: Partial<DomainEvents['ScreeningMatchFound']> = {},
  ): DomainEvents['ScreeningMatchFound'] => {
    const payload = {
      applicationId: randomUUID(),
      displayName: 'Synthetic Applicant Ten',
      screeningResultId: randomUUID(),
      listType: 'sanctions' as const,
      matches: [{ listName: 'OFAC SDN (simulated)', summary: '94% name match (synthetic)' }],
      ...over,
    };
    bus.publish('ScreeningMatchFound', tenantId, payload);
    return payload;
  };

  const openEscalation = async (tenantId: string, token: string) => {
    const { applicationId } = match(tenantId);
    return waitFor(async () =>
      (await listed(token)).find((e) => e.applicationId === applicationId),
    );
  };

  const seededSix = async () =>
    (await db.getRepository(AmlEscalation).findOneByOrFail({ displayName: SIX })).id;

  it('A sanctions decline opens one open escalation', async () => {
    const tenantId = newTenant();
    await db.getRepository(LoanProduct).insert({
      tenantId,
      code: 'PL',
      version: 1,
      name: 'Synthetic personal loan',
      coreProductCode: 'SIM-PL',
      minAmount: money('20000.00'),
      maxAmount: money('500000.00'),
      minTenorMonths: 6,
      maxTenorMonths: 36,
      fee: money('1500.00'),
      autoApprovalLimit: money('300000.00'),
      automation: 'live',
    });
    await db
      .getRepository(RuleSet)
      .insert({ tenantId, productCode: 'PL', version: 1, parameters: PL_RULE_SET_V1 });
    const { token } = await complianceOf(tenantId);
    const applicationId = randomUUID();
    bus.publish('ApplicationSubmitted', tenantId, {
      applicationId,
      productCode: 'PL',
      productVersion: 1,
      amount: money('50000.00'),
      tenorMonths: 12,
      declaredMonthlyIncome: money('78000.00'),
      applicantReference: 'SYN-F6-SANCTIONS',
      displayName: 'Synthetic Applicant Eight',
      birthDate: `${new Date().getUTCFullYear() - 52}-01-01`,
      channel: 'mobile',
    });

    await waitFor(async () => (await listed(token)).some((e) => e.applicationId === applicationId));
    await settle();
    const found = (await listed(token)).filter((e) => e.applicationId === applicationId);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      displayName: 'Synthetic Applicant Eight',
      listType: 'sanctions',
      matches: [{ listName: 'OFAC SDN (simulated)', summary: '94% name match (synthetic)' }],
      status: 'open',
      reviewedBy: null,
      reviewedAt: null,
    });
  });

  it('A repeated screening match does not open a second escalation', async () => {
    const tenantId = newTenant();
    const { token } = await complianceOf(tenantId);
    const payload = match(tenantId);
    await waitFor(async () => (await listed(token)).length === 1);

    bus.publish('ScreeningMatchFound', tenantId, payload);
    await settle();
    const found = (await listed(token)).filter((e) => e.applicationId === payload.applicationId);
    expect(found).toHaveLength(1);
  });

  it("Another tenant's screening match is not visible", async () => {
    const tenantA = newTenant();
    const tenantB = newTenant();
    const { token } = await complianceOf(tenantA);
    const { token: tokenB } = await complianceOf(tenantB);
    const { applicationId } = match(tenantB);
    await waitFor(async () => (await listed(tokenB)).length === 1);

    expect((await listed(token)).some((e) => e.applicationId === applicationId)).toBe(false);
  });

  it('Compliance lists the demo escalations', async () => {
    const res = await list(await signIn('compliance'));
    expect(res.status).toBe(200);
    const body = res.body as EscalationBody[];
    const six = body.findIndex((e) => e.displayName === SIX);
    const seven = body.findIndex((e) => e.displayName === SEVEN);
    expect(six).toBeGreaterThanOrEqual(0);
    expect(seven).toBeGreaterThan(six);
    expect(body[six]).toMatchObject({ status: 'open', reviewedBy: null, reviewedAt: null });
    expect(body[seven]).toMatchObject({ status: 'exported', reviewedBy: 'Diane Yu' });
    expect(body[seven].reviewedAt).toEqual(expect.any(String));
  });

  it("Another tenant's escalations are never listed", async () => {
    const tenantA = newTenant();
    const tenantB = newTenant();
    const { token } = await complianceOf(tenantA);
    const { token: tokenB } = await complianceOf(tenantB);
    const theirs = await openEscalation(tenantB, tokenB);

    expect((await listed(token)).some((e) => e.id === theirs.id)).toBe(false);
    expectProblem(await post(review(theirs.id), token), 404);
    expect((await listed(tokenB)).find((e) => e.id === theirs.id)?.status).toBe('open');
  });

  it('Review records status, reviewer and time', async () => {
    const tenantId = newTenant();
    const { displayName, token } = await complianceOf(tenantId);
    const escalation = await openEscalation(tenantId, token);
    const before = Date.now();

    const res = await post(review(escalation.id), token);
    expect(res.status).toBe(200);
    const body = res.body as EscalationBody;
    expect(body).toMatchObject({ id: escalation.id, status: 'exported', reviewedBy: displayName });
    // Postgres now() and the test clock can differ by a little; allow one second.
    expect(new Date(body.reviewedAt!).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect((await listed(token)).find((e) => e.id === escalation.id)).toEqual(body);
  });

  it('Reviewing an exported escalation is refused', async () => {
    const tenantId = newTenant();
    const { displayName, token } = await complianceOf(tenantId);
    const escalation = await openEscalation(tenantId, token);
    const first = (await post(review(escalation.id), token)).body as EscalationBody;

    expectProblem(await post(review(escalation.id), token), 409);
    expect((await listed(token)).find((e) => e.id === escalation.id)).toMatchObject({
      status: 'exported',
      reviewedBy: displayName,
      reviewedAt: first.reviewedAt,
    });
  });

  it('Unknown escalation returns 404', async () => {
    expectProblem(await post(review(randomUUID()), await signIn('compliance')), 404);
  });

  it('Non-compliance roles get 403', async () => {
    const six = await seededSix();
    for (const username of ['officer', 'admin']) {
      const token = await signIn(username);
      expectProblem(await list(token), 403);
      expectProblem(await post(review(six), token), 403);
    }
    expect((await db.getRepository(AmlEscalation).findOneByOrFail({ id: six })).status).toBe(
      'open',
    );
  });

  it('Unauthenticated escalation request is refused', async () => {
    expectProblem(await list(), 401);
    expectProblem(await post(review(await seededSix())), 401);
  });

  it('Demo seed restores the demo escalations', async () => {
    const token = await signIn('compliance');
    expect((await post(review(await seededSix()), token)).status).toBe(200);

    await seedDemoData(db);
    const body = await listed(token);
    expect(body.filter((e) => e.displayName === SIX)).toHaveLength(1);
    expect(body.filter((e) => e.displayName === SEVEN)).toHaveLength(1);
    expect(body.find((e) => e.displayName === SIX)).toMatchObject({
      status: 'open',
      reviewedBy: null,
    });
    expect(body.find((e) => e.displayName === SEVEN)).toMatchObject({
      status: 'exported',
      reviewedBy: 'Diane Yu',
    });
  });
});
