import { randomUUID } from 'node:crypto';
import { EventBus, type DomainEvent } from '../src/common/events';
import { money } from '../src/common/money';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { Agreement } from '../src/documents/agreement.entity';
import { Offer } from '../src/self-service/offer.entity';
import { DecisionRecord } from '../src/decisioning/decision.entity';
import { Case, CaseActivity, type CaseStage } from '../src/workflow/case.entity';
import { OFFICER_NAME, pdf, statementWorld, type Tenant } from './fixtures/statement-world';

const APPROVER_NAME = 'Synthetic Approver One';
const ABC = { limit: '1000000.00', grades: ['A', 'B', 'C'] };
const COUNTER = {
  decision: 'counter',
  amount: '120000.00',
  tenorMonths: 36,
  reasonCode: 'VERIFIED_INCOME',
  rationale: 'Statements confirm salary',
};
const DECLINE = {
  decision: 'decline',
  reasonCode: 'HIGHER_RISK',
  rationale: 'Obligations too high',
};
const ACCEPT = { acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'web' };

type Authority = { limit: string; grades: string[] } | null;

describe('workflow-credit-approval', () => {
  const {
    w,
    http,
    signIn,
    staffOf,
    tenant,
    referred,
    requestDocuments,
    upload,
    detail,
    expectProblem,
  } = statementWorld();
  const approved: DomainEvent<'CaseApproved'>[] = [];

  beforeAll(() =>
    w.app.get(EventBus).on('CaseApproved', 'test.approvals', (e) => approved.push(e)),
  );

  const settle = () => new Promise((r) => setTimeout(r, 500));
  const waitFor = async <T>(get: () => Promise<T> | T): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };

  const approverOf = async (
    tenantId: string,
    authority: Authority = ABC,
    roles = ['approver'],
    displayName = APPROVER_NAME,
  ) => {
    const username = `u-${randomUUID()}`;
    await w.db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName,
      title: 'Synthetic credit approver',
      unit: 'Synthetic credit',
      roles,
      approvalLimit: authority && money(authority.limit),
      approvalGrades: authority && authority.grades,
    });
    return signIn(username);
  };

  const recommend = (caseId: string, token: string, body: object = COUNTER) =>
    http().post(`/v1/cases/${caseId}/recommendation`).auth(token, { type: 'bearer' }).send(body);

  const decide = (caseId: string, token: string, action = 'approve') =>
    http().post(`/v1/cases/${caseId}/approval`).auth(token, { type: 'bearer' }).send({ action });

  const approvals = (token: string) => http().get('/v1/approvals').auth(token, { type: 'bearer' });

  const inApproval = async (t: Tenant, body: object = COUNTER) => {
    const r = await referred(t);
    expect((await recommend(r.c.id, t.officerToken, body)).status).toBe(201);
    return r;
  };

  const stageOf = async (c: Case) =>
    (await w.db.getRepository(Case).findOneByOrFail({ id: c.id, tenantId: c.tenantId })).stage;
  const waitForStage = (c: Case, stage: CaseStage) =>
    waitFor(async () => (await stageOf(c)) === stage);
  const approvedFor = (c: Case) =>
    approved.filter(
      (e) => e.tenantId === c.tenantId && e.payload.applicationId === c.applicationId,
    );
  const approvalEntries = (c: Case) =>
    w.db.getRepository(CaseActivity).countBy({
      caseId: c.id,
      tenantId: c.tenantId,
      stageBefore: 'approval',
      stageAfter: 'offer',
    });

  const expectRefused = async (c: Case, res: Awaited<ReturnType<typeof decide>>) => {
    expectProblem(res, 403);
    expect(res.body.detail).toMatch(/^Above your authority/);
    expect(await stageOf(c)).toBe('approval');
  };

  it('Approver approves a counter-offer within authority', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const before = (await detail(c.id, t.officerToken)).body.decision;
    expect(before).toMatchObject({
      grade: 'C',
      recommendedTerms: { amount: '100000.00', tenorMonths: 36, annualRate: '19.20' },
    });
    const token = await approverOf(t.tenantId);

    const res = await decide(c.id, token);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      action: 'approve',
      stage: 'offer',
      decidedBy: APPROVER_NAME,
      decidedAt: expect.any(String),
    });
    expect(await stageOf(c)).toBe('offer');
    const [event, ...more] = await waitFor(() => {
      const events = approvedFor(c);
      return events.length ? events : null;
    });
    await settle();
    expect(more).toHaveLength(0);
    expect(approvedFor(c)).toHaveLength(1);
    expect(event.tenantId).toBe(t.tenantId);
    expect(event.payload.applicationId).toBe(c.applicationId);
    expect(event.payload.approvedTerms.amount.toFixed(2)).toBe('120000.00');
    expect(event.payload.approvedTerms.tenorMonths).toBe(36);
    expect(event.payload.approvedTerms.annualRate.toFixed(2)).toBe('19.20');
  });

  it("An approver's counter-offer becomes the offered terms", async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId);

    expect((await decide(c.id, token)).status).toBe(201);

    const res = await detail(c.id, token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      amount: '200000.00',
      tenorMonths: 36,
      offeredAmount: '120000.00',
      offeredTenorMonths: 36,
    });
  });

  it("An amount above the approver's limit is refused", async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId, { limit: '100000.00', grades: ['A', 'B', 'C'] });

    await expectRefused(c, await decide(c.id, token));
    await settle();
    expect(approvedFor(c)).toHaveLength(0);
  });

  it("A grade outside the approver's grades is refused", async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId, { limit: '1000000.00', grades: ['A', 'B'] });

    await expectRefused(c, await decide(c.id, token));
    await settle();
    expect(approvedFor(c)).toHaveLength(0);
  });

  it('An approver without authority is refused', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId, null);

    await expectRefused(c, await decide(c.id, token));
  });

  it('The recommending user cannot approve or return', async () => {
    const t = await tenant();
    const { c } = await referred(t);
    const token = await approverOf(t.tenantId, ABC, ['officer', 'approver']);
    expect((await recommend(c.id, token)).status).toBe(201);

    expectProblem(await decide(c.id, token, 'approve'), 403);
    expectProblem(await decide(c.id, token, 'return'), 403);
    expect(await stageOf(c)).toBe('approval');
  });

  it('Approver returns a case and the officer recommends again', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId);

    const returned = await decide(c.id, token, 'return');
    const again = await recommend(c.id, t.officerToken, {
      decision: 'counter',
      amount: '100000.00',
      tenorMonths: 36,
      rationale: 'In line with the AI recommendation',
    });

    expect(returned.status).toBe(201);
    expect(returned.body).toMatchObject({ action: 'return', stage: 'review' });
    expect(again.status).toBe(201);
    expect(await stageOf(c)).toBe('approval');
    expect((await detail(c.id, t.officerToken)).body.recommendation).toMatchObject({
      amount: '100000.00',
      tenorMonths: 36,
    });
  });

  it('Approving a decline recommendation is refused', async () => {
    const t = await tenant();
    const { c } = await inApproval(t, DECLINE);
    const token = await approverOf(t.tenantId);

    expectProblem(await decide(c.id, token), 422);
    expect(await stageOf(c)).toBe('approval');
  });

  const declinedEntries = (c: Case) =>
    w.db
      .getRepository(CaseActivity)
      .countBy({ caseId: c.id, tenantId: c.tenantId, action: 'Declined by approver' });

  it('Approver declines a decline recommendation', async () => {
    const t = await tenant();
    const { c } = await inApproval(t, DECLINE);
    const decisionBefore = await w.db
      .getRepository(DecisionRecord)
      .findOneByOrFail({ tenantId: c.tenantId, applicationId: c.applicationId });
    const token = await approverOf(t.tenantId, null);

    const res = await decide(c.id, token, 'decline');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      action: 'decline',
      stage: 'declined',
      decidedBy: APPROVER_NAME,
    });
    expect(await stageOf(c)).toBe('declined');
    const { body } = await detail(c.id, token);
    expect(body.activity.at(-1)).toMatchObject({
      actor: APPROVER_NAME,
      action: 'Declined by approver',
      stageBefore: 'approval',
      stageAfter: 'declined',
    });
    expect(
      await w.db
        .getRepository(DecisionRecord)
        .findOneByOrFail({ tenantId: c.tenantId, applicationId: c.applicationId }),
    ).toEqual(decisionBefore);
    expect(approvedFor(c)).toHaveLength(0);
  });

  it('Declining a counter-offer recommendation is refused', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId);

    expectProblem(await decide(c.id, token, 'decline'), 422);
    expect(await stageOf(c)).toBe('approval');
    expect(await declinedEntries(c)).toBe(0);
  });

  it('A second decline changes nothing', async () => {
    const t = await tenant();
    const { c } = await inApproval(t, DECLINE);
    const token = await approverOf(t.tenantId);
    expect((await decide(c.id, token, 'decline')).status).toBe(201);

    expectProblem(await decide(c.id, token, 'decline'), 409);
    expect(await stageOf(c)).toBe('declined');
    expect(await declinedEntries(c)).toBe(1);
  });

  it("Another tenant's case returns 404 on decline", async () => {
    const b = await tenant();
    const { c: theirs } = await inApproval(b, DECLINE);
    const token = await approverOf((await tenant()).tenantId);

    expectProblem(await decide(theirs.id, token, 'decline'), 404);
    expect(await stageOf(theirs)).toBe('approval');
  });

  it('The recommending user cannot decline', async () => {
    const t = await tenant();
    const { c } = await referred(t);
    const token = await approverOf(t.tenantId, ABC, ['officer', 'approver']);
    expect((await recommend(c.id, token, DECLINE)).status).toBe(201);

    expectProblem(await decide(c.id, token, 'decline'), 403);
    expect(await stageOf(c)).toBe('approval');
  });

  it('The approval and the return appear in the case history', async () => {
    const t = await tenant();
    const { c: first } = await inApproval(t);
    const { c: second } = await inApproval(t);
    const token = await approverOf(t.tenantId);

    expect((await decide(first.id, token, 'approve')).status).toBe(201);
    expect((await decide(second.id, token, 'return')).status).toBe(201);
    const firstActivity = (await detail(first.id, token)).body.activity;
    const secondActivity = (await detail(second.id, token)).body.activity;

    expect(firstActivity.at(-1)).toEqual({
      actor: APPROVER_NAME,
      action: 'Approved counter-offer ₱120,000 / 36 months within authority',
      occurredAt: expect.any(String),
      stageBefore: 'approval',
      stageAfter: 'offer',
    });
    expect(secondActivity.at(-1)).toEqual({
      actor: APPROVER_NAME,
      action: 'Returned to officer',
      occurredAt: expect.any(String),
      stageBefore: 'approval',
      stageAfter: 'review',
    });
  });

  it('An officer gets 403 on approve', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await staffOf(t.tenantId, ['officer'], 'Synthetic Officer Two');

    expectProblem(await decide(c.id, token), 403);
    expect(await stageOf(c)).toBe('approval');
  });

  it('A second approval changes nothing', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId);
    expect((await decide(c.id, token)).status).toBe(201);

    expectProblem(await decide(c.id, token), 409);
    await settle();
    expect(await stageOf(c)).toBe('offer');
    expect(approvedFor(c)).toHaveLength(1);
    expect(await approvalEntries(c)).toBe(1);
  });

  it("Another tenant's case returns 404 on approve", async () => {
    const b = await tenant();
    const { c: theirs } = await inApproval(b);
    const token = await approverOf((await tenant()).tenantId);

    expectProblem(await decide(theirs.id, token), 404);
    expect(await stageOf(theirs)).toBe('approval');
  });

  it('Concurrent approvals move the case once', async () => {
    const t = await tenant();
    const { c } = await inApproval(t);
    const token = await approverOf(t.tenantId);

    const statuses = (await Promise.all([decide(c.id, token), decide(c.id, token)]))
      .map((r) => r.status)
      .sort();

    expect(statuses).toEqual([201, 409]);
    await settle();
    expect(approvedFor(c)).toHaveLength(1);
    expect(await approvalEntries(c)).toBe(1);
  });

  it('The approvals list shows the waiting cases and the authority', async () => {
    const a = await tenant();
    const { c } = await inApproval(a);
    await inApproval(await tenant());
    const token = await approverOf(a.tenantId);

    const res = await approvals(token);

    expect(res.status).toBe(200);
    expect(res.body.authority).toEqual({ limit: '1000000.00', grades: ['A', 'B', 'C'] });
    expect(res.body.cases).toHaveLength(1);
    expect(res.body.cases[0]).toMatchObject({
      id: c.id,
      stage: 'approval',
      grade: 'C',
      recommendation: {
        decision: 'counter',
        amount: '120000.00',
        tenorMonths: 36,
        recommendedBy: OFFICER_NAME,
      },
    });
  });

  it('An officer cannot list approvals', async () => {
    const t = await tenant();

    expectProblem(await approvals(t.officerToken), 403);
  });

  it('The seeded approver holds ₱1,000,000 for grades A–C', async () => {
    const res = await approvals(await signIn('approver'));

    expect(res.status).toBe(200);
    expect(res.body.authority).toEqual({ limit: '1000000.00', grades: ['A', 'B', 'C'] });
  });

  it('F2 counter-offer is approved, accepted, signed and disbursed', async () => {
    const t = await tenant();
    const approver = await approverOf(t.tenantId);
    const maker = await staffOf(t.tenantId, ['ops'], 'Synthetic Maker');
    const checker = await staffOf(t.tenantId, ['ops', 'opssup'], 'Synthetic Checker');
    const { c, applicationId, borrower } = await referred(t);
    const asBorrower = (method: 'get' | 'post', path: string) =>
      http()
        [method](`/v1/applications/${applicationId}${path}`)
        .set('Authorization', `Bearer ${borrower.channelToken}`)
        .set('X-Customer-Ref', borrower.customerRef);

    expect((await requestDocuments(c.id, t.officerToken)).status).toBe(201);
    const statements: [string, Buffer][] = [
      ['statement-2026-08.pdf', pdf('august')],
      ['statement-2026-09.pdf', pdf('september')],
      ['statement-2026-10.pdf', pdf('october')],
    ];
    expect((await upload(borrower, applicationId, statements)).status).toBe(201);
    expect((await recommend(c.id, t.officerToken)).status).toBe(201);
    expect((await decide(c.id, approver)).status).toBe(201);
    await waitFor(
      async () =>
        (await w.db.getRepository(Offer).findOneBy({ tenantId: t.tenantId, applicationId }))
          ?.installment,
    );

    const offer = await asBorrower('get', '/offer');

    expect(offer.status).toBe(200);
    expect(offer.body).toMatchObject({
      status: 'pending',
      providerMode: 'simulated',
      amount: '120000.00',
      tenorMonths: 36,
      annualRate: '19.20',
      installment: '5253.33',
      totalInterest: '69120.00',
      fee: '1500.00',
      totalCostOfCredit: '70620.00',
      totalRepayable: '189120.00',
      eir: '37.67',
    });

    expect((await asBorrower('post', '/offer/acceptance').send(ACCEPT)).status).toBe(201);
    await waitFor(
      async () =>
        (await w.db.getRepository(Agreement).findOneBy({ tenantId: t.tenantId, applicationId }))
          ?.envelopeId,
    );
    expect((await asBorrower('post', '/signature')).status).toBe(201);
    await waitForStage(c, 'booking');
    const submitted = await http()
      .post(`/v1/bookings/${applicationId}`)
      .auth(maker, { type: 'bearer' })
      .set('Idempotency-Key', 'bk-f2-1');
    expect(submitted.status).toBe(201);
    await waitForStage(c, 'pending_checker');
    const booked = await http()
      .post(`/v1/bookings/${applicationId}/approval`)
      .auth(checker, { type: 'bearer' });
    expect(booked.status).toBe(201);
    await waitForStage(c, 'disbursed');
  });
});
