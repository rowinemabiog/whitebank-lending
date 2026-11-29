import { In } from 'typeorm';
import { Booking } from '../src/booking/booking.entity';
import { AmlEscalation } from '../src/compliance/aml-escalation.entity';
import { DecisionRecord } from '../src/decisioning/decision.entity';
import { Agreement } from '../src/documents/agreement.entity';
import { ApplicationDocument, StatementAnalysisRecord } from '../src/documents/statement.entity';
import { Application } from '../src/intake/application.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case, type CaseStage } from '../src/workflow/case.entity';
import { PHASE1_TENANT, statementWorld, type Tenant } from './fixtures/statement-world';

const CUSTOMERS = [
  {
    cif: 'SYN-F1-PRIME',
    fullName: 'Synthetic Prime Borrower',
    label: 'Prime borrower: auto-approve',
  },
  {
    cif: 'SYN-F2-THIN',
    fullName: 'Synthetic Thin-File Borrower',
    label: 'Thin file: referred',
  },
  {
    cif: 'SYN-BUREAU-OUTAGE',
    fullName: 'Synthetic Outage Borrower',
    label: 'Bureau outage: manual review',
  },
];

const CONSENTS = [
  { type: 'credit_check', termsVersion: 'CC-2026.1' },
  { type: 'data_processing', termsVersion: 'DP-2026.1' },
  { type: 'terms', termsVersion: 'TC-2026.1' },
];

const PRIME = {
  cif: 'SYN-F1-PRIME',
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '78000.00',
  purpose: 'Home renovation',
  applicant: { fullName: 'Synthetic Prime Borrower', birthDate: '1988-04-12' },
  disbursementAccountRef: 'SYN-ACCT-F1-0001',
  consents: CONSENTS,
};

const THIN = {
  ...PRIME,
  cif: 'SYN-F2-THIN',
  amount: '200000.00',
  tenorMonths: 36,
  declaredMonthlyIncome: '56000.00',
  applicant: { fullName: 'Synthetic Thin-File Borrower', birthDate: '1999-03-08' },
  disbursementAccountRef: 'SYN-ACCT-F2-0001',
};

const OUTAGE = {
  ...PRIME,
  cif: 'SYN-BUREAU-OUTAGE',
  amount: '100000.00',
  tenorMonths: 12,
  declaredMonthlyIncome: '60000.00',
  applicant: { fullName: 'Synthetic Outage Borrower', birthDate: '1985-11-20' },
  disbursementAccountRef: 'SYN-ACCT-BO-0001',
};

const BY_APPLICATION = [
  Booking,
  Agreement,
  AmlEscalation,
  ApplicationDocument,
  StatementAnalysisRecord,
  Offer,
  Case,
];

describe('intake-assisted-application', () => {
  const seededApplications: string[] = [];

  // Declared before statementWorld so it runs before the fixture closes the app.
  afterAll(async () => {
    const db = world.w.db;
    const where = { tenantId: PHASE1_TENANT, applicationId: In(seededApplications) };
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    for (const entity of BY_APPLICATION) await db.getRepository(entity).delete(where);
    await db
      .getRepository(Application)
      .delete({ tenantId: PHASE1_TENANT, id: In(seededApplications) });

    for (const entity of [DecisionRecord, ...BY_APPLICATION])
      expect(await db.getRepository(entity).countBy(where)).toBe(0);
    const [left] = await db.query(
      `SELECT (SELECT count(*) FROM applications WHERE id = ANY($1))::int AS applications,
              (SELECT count(*) FROM consent_records WHERE application_id = ANY($1))::int AS consents,
              (SELECT count(*) FROM case_activity a JOIN cases c ON c.id = a.case_id
                WHERE c.application_id = ANY($1))::int AS activity`,
      [seededApplications],
    );
    expect(left).toEqual({ applications: 0, consents: 0, activity: 0 });
  });

  const world = statementWorld();
  const { w, http, signIn, staffOf, tenant, expectProblem } = world;

  const waitFor = async <T>(get: () => Promise<T>): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };

  const list = (token: string) =>
    http().get('/v1/synthetic-customers').auth(token, { type: 'bearer' });

  const submit = (token: string, body: object) =>
    http().post('/v1/assisted-applications').auth(token, { type: 'bearer' }).send(body);

  const stored = (tenantId: string) => w.db.getRepository(Application).countBy({ tenantId });

  const waitForPipelineSettled = async (
    tenantId: string,
    applicationId: string,
    stage: CaseStage,
  ) => {
    const where = { tenantId, applicationId };
    const c = await waitFor(async () => {
      const found = await w.db.getRepository(Case).findOneBy(where);
      return found?.stage === stage ? found : null;
    });
    if (stage === 'offer')
      await waitFor(async () => (await w.db.getRepository(Offer).findOneBy(where))?.installment);
    return c;
  };

  const seeded = async (body: object, stage: CaseStage) => {
    const res = await submit(await signIn('officer'), body);
    expect(res.status).toBe(201);
    const applicationId = res.body.id as string;
    seededApplications.push(applicationId);
    const c = await waitForPipelineSettled(PHASE1_TENANT, applicationId, stage);
    const decision = await w.db
      .getRepository(DecisionRecord)
      .findOneByOrFail({ tenantId: PHASE1_TENANT, applicationId });
    return { res, c, decision };
  };

  const casesOf = async (token: string) =>
    (await http().get('/v1/cases?status=all').auth(token, { type: 'bearer' })).body as {
      applicationId: string;
    }[];

  const submittedPrime = async (t: Tenant) => {
    const res = await submit(t.officerToken, PRIME);
    expect(res.status).toBe(201);
    await waitForPipelineSettled(t.tenantId, res.body.id as string, 'offer');
    return res;
  };

  it('Officer lists the synthetic customers', async () => {
    const t = await tenant();
    const res = await list(t.officerToken);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(CUSTOMERS);
  });

  it('In production the synthetic customer list returns 404', async () => {
    const t = await tenant();
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expectProblem(await list(t.officerToken), 404);
    } finally {
      process.env.NODE_ENV = env;
    }
    expect(process.env.NODE_ENV).toBe(env);
  });

  it('Officer submits an assisted application for the prime customer', async () => {
    const t = await tenant();
    const res = await submittedPrime(t);
    expect(res.body).toMatchObject({
      productCode: 'PL',
      productVersion: 1,
      amount: '150000.00',
      tenorMonths: 24,
      declaredMonthlyIncome: '78000.00',
      channel: 'branch',
      purpose: 'Home renovation',
      disbursementAccountRef: 'SYN-ACCT-F1-0001',
      applicant: {
        reference: 'SYN-F1-PRIME',
        fullName: 'Synthetic Prime Borrower',
        birthDate: '1988-04-12',
        coreCustomerId: 'SYN-F1-PRIME',
        coreProviderMode: 'simulated',
      },
    });
    expect(res.body.applicant.fieldsFromCore).toEqual(
      expect.arrayContaining(['fullName', 'birthDate', 'disbursementAccountRef']),
    );
    expect(res.body.consents).toHaveLength(3);
    for (const c of res.body.consents) expect(c.channel).toBe('branch');

    const c = await w.db
      .getRepository(Case)
      .findOneByOrFail({ tenantId: t.tenantId, applicationId: res.body.id as string });
    const detail = await http().get(`/v1/cases/${c.id}`).auth(t.officerToken, { type: 'bearer' });
    expect(detail.body.activity[0]).toMatchObject({
      actor: 'Synthetic Officer One',
      action: 'Application submitted from branch',
    });
  });

  it('Assisted submission follows the product rules', async () => {
    const t = await tenant();
    const res = await submit(t.officerToken, { ...PRIME, amount: '500000.01' });
    expectProblem(res, 422);
    expect(res.body.detail).toMatch(/amount/);
    expect(await stored(t.tenantId)).toBe(0);
  });

  it('Assisted submission without a CIF is rejected', async () => {
    const t = await tenant();
    const res = await submit(t.officerToken, { ...PRIME, cif: undefined });
    expectProblem(res, 400);
    expect(res.body.errors.join(' ')).toMatch(/cif/);
    expect(await stored(t.tenantId)).toBe(0);
  });

  it('Assisted submission without consent is rejected', async () => {
    const t = await tenant();
    const res = await submit(t.officerToken, { ...PRIME, consents: [] });
    expectProblem(res, 422);
    for (const type of ['credit_check', 'data_processing', 'terms'])
      expect(res.body.detail).toContain(type);
    expect(await stored(t.tenantId)).toBe(0);
  });

  it('Prime customer is auto-approved', async () => {
    const { c, decision } = await seeded(PRIME, 'offer');
    expect(decision.outcome).toBe('approved');
    expect(c.stage).toBe('offer');
  });

  it('Thin-file customer is referred', async () => {
    const { c, decision } = await seeded(THIN, 'review');
    expect(decision.outcome).toBe('referred');
    expect(c.stage).toBe('review');
  });

  it('Bureau outage customer goes to manual review', async () => {
    const { c, decision } = await seeded(OUTAGE, 'review');
    expect(decision.outcome).toBe('referred');
    expect(
      decision.triggers.filter((x) => x.code === 'PROVIDER_UNAVAILABLE').map((x) => x.detail),
    ).toEqual(['credit-bureau: outage']);
    expect(c.stage).toBe('review');
  });

  it('The same customer can be submitted again', async () => {
    const first = await seeded(PRIME, 'offer');
    const second = await seeded(PRIME, 'offer');
    expect(second.res.body.id).not.toBe(first.res.body.id);
    const cases = await casesOf(await signIn('officer'));
    for (const { res } of [first, second])
      expect(cases.filter((c) => c.applicationId === res.body.id)).toHaveLength(1);
  });

  it('Approver cannot list or submit', async () => {
    const t = await tenant();
    const approver = await staffOf(t.tenantId, ['approver']);
    expectProblem(await list(approver), 403);
    expectProblem(await submit(approver, PRIME), 403);
    expect(await stored(t.tenantId)).toBe(0);
  });

  it('Another tenant does not see the assisted application', async () => {
    const a = await tenant();
    const b = await tenant();
    const res = await submittedPrime(a);
    const id = res.body.id as string;
    expect((await casesOf(b.officerToken)).filter((c) => c.applicationId === id)).toHaveLength(0);
    expect((await casesOf(a.officerToken)).filter((c) => c.applicationId === id)).toHaveLength(1);
  });

  it('Compliance can list but not submit', async () => {
    const t = await tenant();
    const compliance = await staffOf(t.tenantId, ['compliance']);
    const listed = await list(compliance);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual(CUSTOMERS);
    expectProblem(await submit(compliance, PRIME), 403);
    expect(await stored(t.tenantId)).toBe(0);
  });
});
