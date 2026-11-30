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
import { Application } from '../src/intake/application.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case } from '../src/workflow/case.entity';

const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const CATEGORIES = ['credit-bureau', 'kyc', 'aml', 'fraud', 'income-verification'];

interface CaseBody {
  id: string;
  displayName: string;
  stage: string;
}

describe('workflow-case-view', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  const tenants: string[] = [];
  const seededApplications: string[] = [];

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    const assisted = { tenantId: PHASE1_TENANT, applicationId: In(seededApplications) };
    // The trigger refuses DELETE; lifting it inside one transaction hides that from other sessions.
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.getRepository(DecisionRecord).delete(assisted);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    await db.getRepository(Offer).delete(assisted);
    await db.getRepository(Case).delete(assisted);
    await db
      .getRepository(Application)
      .delete({ tenantId: PHASE1_TENANT, id: In(seededApplications) });
    await db.getRepository(RuleSet).delete(where);
    await db.getRepository(LoanProduct).delete(where);
    await db.getRepository(Case).delete(where);
    await db.getRepository(StaffUser).delete(where);
    await app.close();
  });

  const signIn = async (username: string) =>
    (await request(app.getHttpServer()).post('/v1/auth/sessions').send({ username })).body
      .token as string;

  const get = (path: string, token: string) =>
    request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  const seeded = async (displayName: string) =>
    (await db.getRepository(Case).findOneBy({ tenantId: PHASE1_TENANT, displayName }))!;

  const detail = async (displayName: string) => {
    const res = await get(`/v1/cases/${(await seeded(displayName)).id}`, await signIn('officer'));
    expect(res.status).toBe(200);
    return res.body;
  };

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

  const officerOf = async (tenantId: string) => {
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic user',
      title: 'Loan officer',
      unit: 'Synthetic branch',
      roles: ['officer'],
    });
    return signIn(username);
  };

  const decidedCase = async (tenantId: string, applicantReference: string) => {
    const applicationId = randomUUID();
    bus.publish('ApplicationSubmitted', tenantId, {
      applicationId,
      productCode: 'PL',
      productVersion: 1,
      amount: money('150000.00'),
      tenorMonths: 24,
      declaredMonthlyIncome: money('78000.00'),
      applicantReference,
      displayName: 'Synthetic Applicant Nine',
      birthDate: `${new Date().getUTCFullYear() - 31}-01-01`,
      channel: 'mobile',
    });
    for (let i = 0; i < 200; i++) {
      const c = await db.getRepository(Case).findOneBy({ tenantId, applicationId });
      if (c && c.stage !== 'submitted') return c;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };

  it('F1 case detail shows the application', async () => {
    const body = await detail('Synthetic Applicant Three');
    expect(body.application).toEqual({
      customerRef: 'SYN-F1-PRIME',
      declaredMonthlyIncome: '78000.00',
      coreCustomerId: 'SYN-F1-PRIME',
      purpose: null,
      consents: ['credit_check', 'data_processing', 'terms'].map((type) => ({
        type,
        termsVersion: 'v1',
        recordedAt: expect.any(String),
      })),
    });
    const json = JSON.stringify(body);
    for (const key of ['birthDate', 'fullName', 'disbursementAccountRef'])
      expect(json).not.toContain(`"${key}"`);
    expect(json).not.toContain('SYN-ACCT-F1-0001');
  });

  it('Case detail shows the loan purpose', async () => {
    const token = await signIn('officer');
    const submitted = await request(app.getHttpServer())
      .post('/v1/assisted-applications')
      .auth(token, { type: 'bearer' })
      .send({
        cif: 'SYN-F1-PRIME',
        productCode: 'PL',
        amount: '150000.00',
        tenorMonths: 24,
        declaredMonthlyIncome: '78000.00',
        purpose: 'Home renovation',
        applicant: { fullName: 'Synthetic Prime Borrower', birthDate: '1988-04-12' },
        disbursementAccountRef: 'SYN-ACCT-F1-0001',
        consents: [
          { type: 'credit_check', termsVersion: 'CC-2026.1' },
          { type: 'data_processing', termsVersion: 'DP-2026.1' },
          { type: 'terms', termsVersion: 'TC-2026.1' },
        ],
      });
    expect(submitted.status).toBe(201);
    const applicationId = submitted.body.id as string;
    seededApplications.push(applicationId);
    const where = { tenantId: PHASE1_TENANT, applicationId };
    for (let i = 0; i < 200; i++) {
      if ((await db.getRepository(Offer).findOneBy(where))?.installment) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    const c = await db.getRepository(Case).findOneByOrFail(where);
    const res = await get(`/v1/cases/${c.id}`, token);
    expect(res.status).toBe(200);
    expect(res.body.application.purpose).toBe('Home renovation');
  });

  it('Case without an application returns no application', async () => {
    const body = await detail('Synthetic Applicant One');
    expect(body).toMatchObject({ displayName: 'Synthetic Applicant One', stage: 'submitted' });
    expect(body.activity).toHaveLength(1);
    expect(body.application).toBeNull();
    expect(body.decision).toBeNull();
  });

  it('F1 case shows score 742 (A) and every rule passed', async () => {
    const { decision } = await detail('Synthetic Applicant Three');
    expect(decision).toMatchObject({
      outcome: 'approved',
      score: 742,
      grade: 'A',
      probabilityOfDefault: '0.018',
      modelVersion: 'cold-start-v1',
      ruleSetVersion: 1,
      bands: { declineBelow: 600, approveFrom: 700 },
      borrowerReasonCodes: [],
      recommendedTerms: { amount: '150000.00', tenorMonths: 24, annualRate: '14.40' },
    });
    expect(decision.ruleResults).toHaveLength(9);
    for (const r of decision.ruleResults) expect(r.result).toBe('pass');
    expect(decision.scoreReasons.length).toBeGreaterThan(0);
    for (const r of decision.scoreReasons) {
      expect(r.staffText).toEqual(expect.any(String));
      expect(r).not.toHaveProperty('borrowerText');
    }
  });

  it('F6 case shows the knockout and is not scored', async () => {
    const { decision } = await detail('Synthetic Applicant Four');
    expect(decision).toMatchObject({
      outcome: 'declined',
      score: null,
      grade: null,
      recommendedTerms: null,
      borrowerReasonCodes: ['POLICY_REQUIREMENTS_NOT_MET'],
    });
    expect(decision.ruleResults).toContainEqual(
      expect.objectContaining({ id: 'sanctions', kind: 'knockout', result: 'fail' }),
    );
    expect(decision.checks).toContainEqual(
      expect.objectContaining({ category: 'aml', result: 'Match: OFAC SDN (simulated)' }),
    );
  });

  it('F1 checks are labelled simulated', async () => {
    const { decision } = await detail('Synthetic Applicant Three');
    const results = ['Full file · score 780', 'Pass', 'Clear', 'Low risk', 'Verified'];
    expect(decision.checks).toEqual(
      CATEGORIES.map((category, i) => ({
        category,
        providerMode: 'simulated',
        result: results[i],
        unavailableReason: null,
      })),
    );
  });

  it('Unavailable checks show their reason', async () => {
    const t = await tenant();
    const { id } = await decidedCase(t, 'SYN-OUTAGE');
    const res = await get(`/v1/cases/${id}`, await officerOf(t));
    expect(res.status).toBe(200);
    expect(res.body.decision.checks).toEqual(
      CATEGORIES.map((category) => ({
        category,
        providerMode: 'simulated',
        result: null,
        unavailableReason: 'outage',
      })),
    );
  });

  it('A role without access gets 403 on the case view', async () => {
    const { id } = await seeded('Synthetic Applicant Three');
    expectProblem(await get(`/v1/cases/${id}`, await signIn('ops')), 403);
  });

  it("Another tenant's case view returns 404", async () => {
    const b = await tenant();
    const { id } = await decidedCase(b, 'SYN-F1-PRIME');
    const a = randomUUID();
    tenants.push(a);
    const res = await get(`/v1/cases/${id}`, await officerOf(a));
    expectProblem(res, 404);
    expect(JSON.stringify(res.body)).not.toContain('SYN-F1-PRIME');
  });

  it('Demo seed runs again without a second decided case', async () => {
    await seedDemoData(db);
    const token = await signIn('officer');
    const res = await get('/v1/cases?status=all', token);
    for (const [name, stage, outcome] of [
      ['Synthetic Applicant Three', 'offer', 'approved'],
      ['Synthetic Applicant Four', 'declined', 'declined'],
    ]) {
      const matching = (res.body as CaseBody[]).filter((c) => c.displayName === name);
      expect(matching).toEqual([expect.objectContaining({ stage })]);
      const view = await get(`/v1/cases/${matching[0].id}`, token);
      expect(view.body.decision).toMatchObject({ outcome });
    }
  });
});
