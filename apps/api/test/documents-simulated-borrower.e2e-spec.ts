import { randomUUID } from 'node:crypto';
import { money } from '../src/common/money';
import { Agreement } from '../src/documents/agreement.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case, type CaseStage } from '../src/workflow/case.entity';
import { OFFICER_NAME, statementWorld, type Tenant } from './fixtures/statement-world';

const APPROVER_NAME = 'Synthetic Approver One';
const BORROWER_NAME = 'Synthetic Statement Applicant';
const COUNTER = {
  decision: 'counter',
  amount: '120000.00',
  tenorMonths: 36,
  reasonCode: 'VERIFIED_INCOME',
  rationale: 'Statements confirm salary',
};

interface Activity {
  actor: string;
  action: string;
}

describe('documents-simulated-borrower', () => {
  const {
    w,
    http,
    signIn,
    staffOf,
    tenant,
    submitted,
    referred,
    requestDocuments,
    detail,
    documents,
    openRequests,
    expectProblem,
  } = statementWorld();

  const waitFor = async <T>(get: () => Promise<T>): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };

  const approverOf = async (tenantId: string) => {
    const username = `u-${randomUUID()}`;
    await w.db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: APPROVER_NAME,
      title: 'Synthetic credit approver',
      unit: 'Synthetic credit',
      roles: ['approver'],
      approvalLimit: money('1000000.00'),
      approvalGrades: ['A', 'B', 'C'],
    });
    return signIn(username);
  };

  const simulate = (caseId: string, token: string, action: unknown) =>
    http()
      .post(`/v1/cases/${caseId}/simulated-borrower-action`)
      .auth(token, { type: 'bearer' })
      .send({ action });

  const recommend = (caseId: string, token: string) =>
    http().post(`/v1/cases/${caseId}/recommendation`).auth(token, { type: 'bearer' }).send(COUNTER);

  const approve = (caseId: string, token: string) =>
    http()
      .post(`/v1/cases/${caseId}/approval`)
      .auth(token, { type: 'bearer' })
      .send({ action: 'approve' });

  const stageOf = async (c: Case) =>
    (await w.db.getRepository(Case).findOneByOrFail({ id: c.id, tenantId: c.tenantId })).stage;
  const waitForStage = (c: Case, stage: CaseStage) =>
    waitFor(async () => (await stageOf(c)) === stage);
  const offerOf = (c: Case) =>
    w.db.getRepository(Offer).findOneBy({ tenantId: c.tenantId, applicationId: c.applicationId });
  const offerReady = (c: Case) => waitFor(async () => (await offerOf(c))?.installment);
  const agreementSent = (c: Case) =>
    waitFor(
      async () =>
        (
          await w.db
            .getRepository(Agreement)
            .findOneBy({ tenantId: c.tenantId, applicationId: c.applicationId })
        )?.envelopeId,
    );

  const requested = async (t: Tenant) => {
    const r = await referred(t);
    expect((await requestDocuments(r.c.id, t.officerToken)).status).toBe(201);
    return r.c;
  };

  const offered = async (t: Tenant) => {
    const { c } = await submitted(t, 'SYN-F1-PRIME', 'offer', 'mobile');
    await offerReady(c);
    return c;
  };

  const inDocumentation = async (t: Tenant, token: string) => {
    const c = await offered(t);
    expect((await simulate(c.id, token, 'accept-offer')).status).toBe(204);
    await waitForStage(c, 'documentation');
    await agreementSent(c);
    return c;
  };

  const activity = async (c: Case, token: string) =>
    (await detail(c.id, token)).body.activity as Activity[];

  it("Officer simulates the borrower's upload", async () => {
    const t = await tenant();
    const c = await requested(t);

    const res = await simulate(c.id, t.officerToken, 'upload-statements');

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await openRequests(c)).toBe(0);
    const docs = (await documents(c.id, t.officerToken)).body;
    expect(docs.uploads).toHaveLength(3);
    for (const u of docs.uploads) expect(u.contentType).toBe('application/pdf');
    expect(docs.statementAnalysis).toMatchObject({
      outcome: 'analysed',
      averageMonthlySalaryCredit: '54800.00',
      providerMode: 'simulated',
    });
    expect(await stageOf(c)).toBe('review');
  });

  it('Approver simulates the borrower accepting the offer', async () => {
    const t = await tenant();
    const approver = await staffOf(t.tenantId, ['approver'], APPROVER_NAME);
    const c = await offered(t);

    const res = await simulate(c.id, approver, 'accept-offer');

    expect(res.status).toBe(204);
    expect(await offerOf(c)).toMatchObject({
      acceptanceChannel: 'mobile',
      acceptedDisclosureVersion: 'TIL-PH-2026.1',
    });
    await waitForStage(c, 'documentation');
  });

  it('Approver simulates the borrower signing', async () => {
    const t = await tenant();
    const approver = await staffOf(t.tenantId, ['approver'], APPROVER_NAME);
    const c = await inDocumentation(t, approver);

    const res = await simulate(c.id, approver, 'sign');

    expect(res.status).toBe(204);
    const { certificate } = (await documents(c.id, approver)).body;
    expect(certificate).toMatchObject({ providerMode: 'simulated' });
    await waitForStage(c, 'booking');
  });

  it('An action that does not apply returns 409', async () => {
    const t = await tenant();
    const { c } = await referred(t);
    expect((await recommend(c.id, t.officerToken)).status).toBe(201);
    const before = await activity(c, t.officerToken);

    for (const action of ['upload-statements', 'accept-offer', 'sign'])
      expectProblem(await simulate(c.id, t.officerToken, action), 409);

    expect(await stageOf(c)).toBe('approval');
    expect(await activity(c, t.officerToken)).toEqual(before);
  });

  it('An unknown action returns 422', async () => {
    const t = await tenant();
    const c = await requested(t);

    expectProblem(await simulate(c.id, t.officerToken, 'withdraw'), 422);
    expect(await openRequests(c)).toBe(1);
  });

  it('In production the endpoint returns 404 and no action is offered', async () => {
    const t = await tenant();
    const c = await requested(t);
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expectProblem(await simulate(c.id, t.officerToken, 'upload-statements'), 404);
      const read = await detail(c.id, t.officerToken);
      expect(read.status).toBe(200);
      expect(read.body.simulatedBorrowerAction).toBeNull();
    } finally {
      if (nodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = nodeEnv;
    }
    expect(await openRequests(c)).toBe(1);
  });

  it('Without simulated identity the endpoint returns 404', async () => {
    const t = await tenant();
    const c = await requested(t);
    const identityMode = process.env.IDENTITY_MODE;
    delete process.env.IDENTITY_MODE;
    try {
      expectProblem(await simulate(c.id, t.officerToken, 'upload-statements'), 404);
    } finally {
      if (identityMode === undefined) delete process.env.IDENTITY_MODE;
      else process.env.IDENTITY_MODE = identityMode;
    }
    expect(await openRequests(c)).toBe(1);
    expect((await simulate(c.id, t.officerToken, 'upload-statements')).status).toBe(204);
  });

  it('Compliance cannot simulate', async () => {
    const t = await tenant();
    const c = await requested(t);
    const compliance = await staffOf(t.tenantId, ['compliance'], 'Synthetic Compliance One');

    expectProblem(await simulate(c.id, compliance, 'upload-statements'), 403);
    expect(await openRequests(c)).toBe(1);
  });

  it("Another tenant's case returns 404", async () => {
    const a = await tenant();
    const b = await tenant();
    const c = await requested(a);

    expectProblem(await simulate(c.id, b.officerToken, 'upload-statements'), 404);
    expect(await openRequests(c)).toBe(1);
    expect((await simulate(c.id, a.officerToken, 'upload-statements')).status).toBe(204);
  });

  it('The history shows each simulated step labelled as simulated', async () => {
    const t = await tenant();
    const approver = await approverOf(t.tenantId);
    const c = await requested(t);

    expect((await simulate(c.id, t.officerToken, 'upload-statements')).status).toBe(204);
    expect((await recommend(c.id, t.officerToken)).status).toBe(201);
    expect((await approve(c.id, approver)).status).toBe(201);
    await offerReady(c);
    expect((await simulate(c.id, approver, 'accept-offer')).status).toBe(204);
    await waitForStage(c, 'documentation');
    await agreementSent(c);
    expect((await simulate(c.id, approver, 'sign')).status).toBe(204);
    await waitForStage(c, 'booking');
    const history = await activity(c, t.officerToken);

    const byBorrower = history.filter((e) => e.actor === BORROWER_NAME).map((e) => e.action);
    const labelled = [
      `Uploaded bank statements · simulated by ${OFFICER_NAME}`,
      `Accepted the offer and acknowledged the disclosure statement · simulated by ${APPROVER_NAME}`,
      `E-signed the loan documents · simulated by ${APPROVER_NAME}`,
    ];
    expect(byBorrower.filter((a) => labelled.includes(a))).toEqual(labelled);
    const bySystem = history.filter((e) => e.actor === 'System').map((e) => e.action);
    for (const action of ['Bank statements analysed', 'Offer accepted', 'Agreement signed'])
      expect(bySystem).toContainEqual(expect.stringContaining(action));
    const actions = history.map((e) => e.action);
    expect(actions).not.toContain('Uploaded bank statements in the app');
    expect(actions.indexOf(labelled[1])).toBeLessThan(actions.indexOf('Offer accepted'));
    expect(actions.indexOf(labelled[2])).toBeLessThan(actions.indexOf('Agreement signed'));
  });

  it("The simulated action follows the case's state", async () => {
    const t = await tenant();
    const { c } = await referred(t);

    const before = (await detail(c.id, t.officerToken)).body.simulatedBorrowerAction;
    expect((await requestDocuments(c.id, t.officerToken)).status).toBe(201);
    const after = (await detail(c.id, t.officerToken)).body.simulatedBorrowerAction;

    expect(before).toBeNull();
    expect(after).toBe('upload-statements');
  });

  it('F2 runs end to end with simulated borrower steps', async () => {
    const t = await tenant();
    const approver = await approverOf(t.tenantId);
    const maker = await staffOf(t.tenantId, ['ops'], 'Synthetic Maker');
    const checker = await staffOf(t.tenantId, ['ops', 'opssup'], 'Synthetic Checker');
    const { c, applicationId } = await referred(t);

    expect((await requestDocuments(c.id, t.officerToken)).status).toBe(201);
    expect((await simulate(c.id, t.officerToken, 'upload-statements')).status).toBe(204);
    expect((await recommend(c.id, t.officerToken)).status).toBe(201);
    expect((await approve(c.id, approver)).status).toBe(201);
    await offerReady(c);
    expect((await simulate(c.id, approver, 'accept-offer')).status).toBe(204);
    await waitForStage(c, 'documentation');
    await agreementSent(c);
    expect((await simulate(c.id, approver, 'sign')).status).toBe(204);
    await waitForStage(c, 'booking');
    const booking = await http()
      .post(`/v1/bookings/${applicationId}`)
      .auth(maker, { type: 'bearer' })
      .set('Idempotency-Key', `bk-sim-${randomUUID()}`);
    expect(booking.status).toBe(201);
    await waitForStage(c, 'pending_checker');
    const booked = await http()
      .post(`/v1/bookings/${applicationId}/approval`)
      .auth(checker, { type: 'bearer' });
    expect(booked.status).toBe(201);
    await waitForStage(c, 'disbursed');
  });
});
