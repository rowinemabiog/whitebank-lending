import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus } from '../src/common/events';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1, seedDemoData } from '../src/db/seed';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Case, CaseActivity, CaseRecommendation } from '../src/workflow/case.entity';

const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const OFFICER_NAME = 'Synthetic Officer One';
const COUNTER = {
  decision: 'counter',
  amount: '120000.00',
  tenorMonths: 36,
  reasonCode: 'VERIFIED_INCOME',
  rationale: 'Statements confirm salary',
};

describe('workflow-recommendation', () => {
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
    await seedDemoData(db);
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    await db.getRepository(RuleSet).delete(where);
    await db.getRepository(LoanProduct).delete(where);
    await db.getRepository(Case).delete(where);
    await db.getRepository(StaffUser).delete(where);
    await app.close();
  });

  const signIn = async (username: string) =>
    (await request(app.getHttpServer()).post('/v1/auth/sessions').send({ username })).body
      .token as string;

  const recommend = (caseId: string, token: string, body: object) =>
    request(app.getHttpServer())
      .post(`/v1/cases/${caseId}/recommendation`)
      .auth(token, { type: 'bearer' })
      .send(body);

  const detail = (caseId: string, token: string) =>
    request(app.getHttpServer()).get(`/v1/cases/${caseId}`).auth(token, { type: 'bearer' });

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  };

  const stageOf = async (c: Case) =>
    (await db.getRepository(Case).findOneByOrFail({ id: c.id, tenantId: c.tenantId })).stage;
  const recommendationsOf = (c: Case) =>
    db.getRepository(CaseRecommendation).countBy({ caseId: c.id, tenantId: c.tenantId });

  const tenant = async () => {
    const tenantId = randomUUID();
    tenants.push(tenantId);
    const { identifiers } = await db.getRepository(LoanProduct).insert({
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
    return tenantId;
  };

  const staffOf = async (tenantId: string, roles: string[], displayName = OFFICER_NAME) => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName,
      title: 'Synthetic title',
      unit: 'Synthetic unit',
      roles,
    });
    return signIn(username);
  };

  const referredCase = async (tenantId: string, applicantReference = 'SYN-F2-THIN') => {
    const applicationId = randomUUID();
    bus.publish('ApplicationSubmitted', tenantId, {
      applicationId,
      productCode: 'PL',
      productVersion: 1,
      amount: money('200000.00'),
      tenorMonths: 36,
      declaredMonthlyIncome: money('56000.00'),
      applicantReference,
      displayName: 'Synthetic Referred Applicant',
      birthDate: `${new Date().getUTCFullYear() - 27}-01-01`,
      channel: 'web',
    });
    for (let i = 0; i < 200; i++) {
      const c = await db.getRepository(Case).findOneBy({ tenantId, applicationId });
      if (c?.stage === 'review') return c;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('the case never reached review');
  };

  const setup = async (applicantReference?: string) => {
    const tenantId = await tenant();
    const token = await staffOf(tenantId, ['officer']);
    return { tenantId, token, c: await referredCase(tenantId, applicantReference) };
  };

  it('Officer recommends a counter-offer with a reason code', async () => {
    const { token, c } = await setup();

    const res = await recommend(c.id, token, COUNTER);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      decision: 'counter',
      amount: '120000.00',
      tenorMonths: 36,
      reasonCode: 'VERIFIED_INCOME',
      override: true,
      aiTerms: { amount: '100000.00', tenorMonths: 36 },
    });
    expect(await stageOf(c)).toBe('approval');
  });

  it('A recommendation without a rationale is refused', async () => {
    const { token, c } = await setup();

    const body = { ...COUNTER, rationale: undefined };
    expectProblem(await recommend(c.id, token, body), 400);
    expect(await stageOf(c)).toBe('review');
  });

  it('An approval must match the requested terms', async () => {
    const { token, c } = await setup();

    const res = await recommend(c.id, token, {
      ...COUNTER,
      decision: 'approve',
      amount: '150000.00',
    });

    expectProblem(res, 422);
    expect(await stageOf(c)).toBe('review');
  });

  it('A decline with terms is refused', async () => {
    const { token, c } = await setup();

    const res = await recommend(c.id, token, {
      ...COUNTER,
      decision: 'decline',
      amount: '100000.00',
      reasonCode: 'HIGHER_RISK',
    });

    expectProblem(res, 422);
    expect(await stageOf(c)).toBe('review');
  });

  it("An amount outside the product's limits is refused", async () => {
    const { token, c } = await setup();

    const res = await recommend(c.id, token, { ...COUNTER, amount: '600000.00' });

    expectProblem(res, 422);
    expect(await stageOf(c)).toBe('review');
    expect(await recommendationsOf(c)).toBe(0);
  });

  it('An override without a reason code is refused', async () => {
    const { token, c } = await setup();

    const body = { ...COUNTER, reasonCode: undefined };
    const res = await recommend(c.id, token, body);

    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/^This differs from the AI recommendation/);
    expect(await stageOf(c)).toBe('review');
    expect(await recommendationsOf(c)).toBe(0);
  });

  it('A recommendation matching the AI terms needs no reason code', async () => {
    const { token, c } = await setup();

    const res = await recommend(c.id, token, {
      decision: 'counter',
      amount: '100000.00',
      tenorMonths: 36,
      rationale: 'In line with the AI recommendation',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ override: false, reasonCode: null });
    expect(await stageOf(c)).toBe('approval');
  });

  it('Without AI terms every approval is an override', async () => {
    const { token, c } = await setup('SYN-OUTAGE');

    const res = await recommend(c.id, token, {
      decision: 'approve',
      amount: '200000.00',
      tenorMonths: 36,
      rationale: 'Approve as requested',
    });

    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/^This differs from the AI recommendation/);
    expect(await stageOf(c)).toBe('review');
  });

  it('The override and its reason code appear in the case history', async () => {
    const { token, c } = await setup();

    expect((await recommend(c.id, token, COUNTER)).status).toBe(201);
    const res = await detail(c.id, token);

    expect(res.status).toBe(200);
    expect(res.body.activity.at(-1)).toEqual({
      actor: OFFICER_NAME,
      action:
        'Recommended counter-offer ₱120,000 / 36 months · override: Verified income supports a higher amount',
      occurredAt: expect.any(String),
      stageBefore: 'review',
      stageAfter: 'approval',
    });
    expect(JSON.stringify(res.body.activity)).not.toContain('Statements confirm salary');
  });

  it('Approver and ops users get 403', async () => {
    const two = await db
      .getRepository(Case)
      .findOneByOrFail({ tenantId: PHASE1_TENANT, displayName: 'Synthetic Applicant Two' });

    for (const username of ['approver', 'ops'])
      expectProblem(await recommend(two.id, await signIn(username), COUNTER), 403);
    expect(await stageOf(two)).toBe('review');
  });

  it('A case waiting for documents returns 409 on recommend', async () => {
    const { token, c } = await setup();
    const requested = await request(app.getHttpServer())
      .post(`/v1/cases/${c.id}/document-requests`)
      .auth(token, { type: 'bearer' })
      .send({ documentType: 'bank_statements' });
    expect(requested.status).toBe(201);

    expectProblem(await recommend(c.id, token, COUNTER), 409);
    expect(await stageOf(c)).toBe('review');
    expect(await recommendationsOf(c)).toBe(0);
  });

  it('A case not in review returns 409', async () => {
    const { token, c } = await setup();
    expect((await recommend(c.id, token, COUNTER)).status).toBe(201);

    expectProblem(await recommend(c.id, token, COUNTER), 409);
    expect(await recommendationsOf(c)).toBe(1);
  });

  it("Another tenant's case returns 404", async () => {
    const { c: theirs } = await setup();
    const token = await staffOf(await tenant(), ['officer']);

    expectProblem(await recommend(theirs.id, token, COUNTER), 404);
    expect(await stageOf(theirs)).toBe('review');
    expect(await recommendationsOf(theirs)).toBe(0);
  });

  it('Concurrent recommendations move the case once', async () => {
    const { token, c } = await setup();

    const statuses = (
      await Promise.all([recommend(c.id, token, COUNTER), recommend(c.id, token, COUNTER)])
    )
      .map((r) => r.status)
      .sort();

    expect(statuses).toEqual([201, 409]);
    expect(await recommendationsOf(c)).toBe(1);
    expect(
      await db
        .getRepository(CaseActivity)
        .countBy({ caseId: c.id, tenantId: c.tenantId, stageAfter: 'approval' }),
    ).toBe(1);
  });

  it('A case in approval stays open and ignores a late decision', async () => {
    const { tenantId, token, c } = await setup();
    expect((await recommend(c.id, token, COUNTER)).status).toBe(201);

    bus.publish('DecisionMade', tenantId, {
      applicationId: c.applicationId,
      decisionRecordId: randomUUID(),
      outcome: 'approved',
      grade: 'C',
      recommendedTerms: null,
      reasonCodes: [],
    });
    await new Promise((r) => setTimeout(r, 200));
    const open = await request(app.getHttpServer())
      .get('/v1/cases')
      .auth(token, { type: 'bearer' });

    expect(await stageOf(c)).toBe('approval');
    expect(open.status).toBe(200);
    expect((open.body as { id: string }[]).map((x) => x.id)).toContain(c.id);
  });

  it('Case detail shows the recommendation and the AI terms', async () => {
    const { token, c } = await setup();
    expect((await recommend(c.id, token, COUNTER)).status).toBe(201);

    const res = await detail(c.id, token);

    expect(res.status).toBe(200);
    expect(res.body.recommendation).toMatchObject({
      decision: 'counter',
      amount: '120000.00',
      tenorMonths: 36,
      reasonCode: 'VERIFIED_INCOME',
      override: true,
      aiTerms: { amount: '100000.00', tenorMonths: 36 },
      recommendedBy: OFFICER_NAME,
    });
    expect(res.body.decision.recommendedTerms).toEqual({
      amount: '100000.00',
      tenorMonths: 36,
      annualRate: '19.20',
    });
  });

  it('The F2 demo case is referred with AI terms', async () => {
    const two = await db
      .getRepository(Case)
      .findOneByOrFail({ tenantId: PHASE1_TENANT, displayName: 'Synthetic Applicant Two' });

    const res = await detail(two.id, await signIn('officer'));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      stage: 'review',
      application: { customerRef: 'SYN-F2-THIN' },
      decision: {
        outcome: 'referred',
        score: 610,
        grade: 'C',
        recommendedTerms: { amount: '100000.00', tenorMonths: 36, annualRate: '19.20' },
      },
    });
    expect(res.body.decision.triggers.map((t: { code: string }) => t.code)).toEqual([
      'THIN_FILE',
      'SCORE_IN_REFERRAL_BAND',
    ]);
  });
});
