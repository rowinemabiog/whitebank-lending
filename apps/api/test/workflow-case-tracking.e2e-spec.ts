import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus, type DomainEvents } from '../src/common/events';
import { Decimal, money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { seedDemoData } from '../src/db/seed';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { Case, CaseActivity, type CaseStage } from '../src/workflow/case.entity';

const SEEDED = [
  ['Synthetic Applicant One', 'submitted'],
  ['Synthetic Applicant Two', 'review'],
  ['Synthetic Applicant Three', 'offer'],
  ['Synthetic Applicant Four', 'declined'],
  ['Synthetic Applicant Five', 'disbursed'],
  ['Synthetic Applicant Eleven', 'booking'],
];

interface CaseBody {
  id: string;
  applicationId: string;
  displayName: string;
  stage: CaseStage;
  submittedAt: string;
}

describe('workflow-case-tracking', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  let tenantA: string;
  let tenantB: string;

  const signIn = async (username: string) =>
    (await request(app.getHttpServer()).post('/v1/auth/sessions').send({ username })).body
      .token as string;

  beforeEach(async () => {
    tenantA = randomUUID();
    tenantB = randomUUID();
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await db.getRepository(Case).delete({ tenantId: In([tenantA, tenantB]) });
    await db.getRepository(StaffUser).delete({ tenantId: In([tenantA, tenantB]) });
    await app.close();
  });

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

  const get = (path: string, token?: string) => {
    const req = request(app.getHttpServer()).get(path);
    return token ? req.auth(token, { type: 'bearer' }) : req;
  };

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status });
  };

  const waitFor = async (check: () => Promise<boolean> | boolean) => {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('timed out');
  };

  const caseOf = (tenantId: string, applicationId: string) =>
    db.getRepository(Case).findOneBy({ tenantId, applicationId });

  const activityOf = async (tenantId: string, applicationId: string) =>
    db.getRepository(CaseActivity).countBy({
      tenantId,
      caseId: (await caseOf(tenantId, applicationId))!.id,
    });

  const waitForStage = (tenantId: string, applicationId: string, stage: CaseStage) =>
    waitFor(async () => (await caseOf(tenantId, applicationId))?.stage === stage);

  const submit = async (
    tenantId: string,
    over: Partial<DomainEvents['ApplicationSubmitted']> = {},
  ) => {
    const applicationId = over.applicationId ?? randomUUID();
    bus.publish('ApplicationSubmitted', tenantId, {
      applicationId,
      productCode: 'PL',
      productVersion: 1,
      amount: money('150000'),
      tenorMonths: 24,
      declaredMonthlyIncome: money('85000'),
      applicantReference: 'SYN-F1-PRIME',
      displayName: 'Synthetic Applicant Six',
      birthDate: '1990-01-01',
      channel: 'mobile',
      ...over,
    });
    await waitForStage(tenantId, applicationId, 'submitted');
    return applicationId;
  };

  const decide = (
    tenantId: string,
    applicationId: string,
    outcome: DomainEvents['DecisionMade']['outcome'],
    recommendedTerms: DomainEvents['DecisionMade']['recommendedTerms'] = null,
  ) =>
    bus.publish('DecisionMade', tenantId, {
      applicationId,
      decisionRecordId: randomUUID(),
      outcome,
      grade: outcome === 'declined' ? null : 'A',
      recommendedTerms,
      reasonCodes: [],
    });

  const terms = {
    amount: money('150000'),
    tenorMonths: 24,
    annualRate: new Decimal('14.4'),
  };

  const warnings = () => jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

  const names = (body: CaseBody[]) => body.map((c) => c.displayName);

  it('Submitted application creates a case', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA);
    const res = await get('/v1/cases', token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        applicationId,
        displayName: 'Synthetic Applicant Six',
        productCode: 'PL',
        productVersion: 1,
        productName: 'PL',
        amount: '150000.00',
        tenorMonths: 24,
        channel: 'mobile',
        stage: 'submitted',
      }),
    ]);
  });

  it('Duplicate submission does not create a second case', async () => {
    const applicationId = await submit(tenantA);
    const warn = warnings();
    await submit(tenantA, { applicationId, displayName: 'Synthetic Applicant Seven' });
    bus.publish('LoanBooked', tenantA, {
      applicationId,
      bookingId: 'b',
      coreLoanReference: 'c',
      checkerName: 'Synthetic Checker',
    });
    await waitFor(() => warn.mock.calls.length > 0);
    expect(await db.getRepository(Case).countBy({ tenantId: tenantA, applicationId })).toBe(1);
    expect((await caseOf(tenantA, applicationId))!.displayName).toBe('Synthetic Applicant Six');
    expect(await activityOf(tenantA, applicationId)).toBe(1);
  });

  it('Approve moves the case to Offer', async () => {
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'approved');
    await waitForStage(tenantA, applicationId, 'offer');
  });

  it('Refer moves the case to Review', async () => {
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'referred');
    await waitForStage(tenantA, applicationId, 'review');
  });

  it('An approval with terms sets the offered terms', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'approved', terms);
    await waitForStage(tenantA, applicationId, 'offer');
    const res = await get('/v1/cases', token);
    expect(res.status).toBe(200);
    expect(res.body.find((c: CaseBody) => c.applicationId === applicationId)).toMatchObject({
      amount: '150000.00',
      tenorMonths: 24,
      offeredAmount: '150000.00',
      offeredTenorMonths: 24,
    });
  });

  it('A referral sets no offered terms', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'referred', terms);
    await waitForStage(tenantA, applicationId, 'review');
    const { id } = (await caseOf(tenantA, applicationId))!;
    const res = await get(`/v1/cases/${id}`, token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ offeredAmount: null, offeredTenorMonths: null });
  });

  it('Decline closes the case', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'declined');
    await waitForStage(tenantA, applicationId, 'declined');
    const closed = await get('/v1/cases?status=closed', token);
    const open = await get('/v1/cases?status=open', token);
    expect(closed.body.map((c: CaseBody) => c.applicationId)).toEqual([applicationId]);
    expect(open.body).toEqual([]);
  });

  it('A later decision moves a referred case', async () => {
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'referred');
    await waitForStage(tenantA, applicationId, 'review');
    decide(tenantA, applicationId, 'approved');
    await waitForStage(tenantA, applicationId, 'offer');
  });

  it('An approved case moves through to Disbursed', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'approved');
    await waitForStage(tenantA, applicationId, 'offer');
    const terms = { amount: money('150000'), tenorMonths: 24, annualRate: money('14.4') };
    bus.publish('OfferAccepted', tenantA, { applicationId, offerId: 'o', acceptedTerms: terms });
    bus.publish('AgreementSigned', tenantA, { applicationId, agreementId: 'a' });
    bus.publish('BookingSubmitted', tenantA, {
      applicationId,
      bookingId: 'b',
      makerName: 'Synthetic Maker',
    });
    bus.publish('LoanBooked', tenantA, {
      applicationId,
      bookingId: 'b',
      coreLoanReference: 'c',
      checkerName: 'Synthetic Checker',
    });
    await waitForStage(tenantA, applicationId, 'disbursed');
    const closed = await get('/v1/cases?status=closed', token);
    expect(closed.body.map((c: CaseBody) => c.applicationId)).toEqual([applicationId]);
  });

  it('A signature on a case still in offer moves it to booking', async () => {
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'approved');
    await waitForStage(tenantA, applicationId, 'offer');
    bus.publish('AgreementSigned', tenantA, { applicationId, agreementId: 'a' });
    await waitForStage(tenantA, applicationId, 'booking');
    const c = (await caseOf(tenantA, applicationId))!;
    const [last] = await db.getRepository(CaseActivity).find({
      where: { tenantId: tenantA, caseId: c.id },
      order: { occurredAt: 'DESC', id: 'DESC' },
      take: 1,
    });
    expect(last).toMatchObject({
      action: 'Agreement signed',
      stageBefore: 'offer',
      stageAfter: 'booking',
    });
  });

  it('An out-of-order event changes nothing', async () => {
    const applicationId = await submit(tenantA);
    const warn = warnings();
    const eventId = bus.publish('LoanBooked', tenantA, {
      applicationId,
      bookingId: 'b',
      coreLoanReference: 'c',
      checkerName: 'Synthetic Checker',
    });
    await waitFor(() => warn.mock.calls.length > 0);
    expect((await caseOf(tenantA, applicationId))!.stage).toBe('submitted');
    expect(await activityOf(tenantA, applicationId)).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = JSON.stringify(warn.mock.calls[0]);
    expect(line).toContain(eventId);
    expect(line).toContain('LoanBooked');
    expect(line).not.toContain('Synthetic Applicant Six');
  });

  it("Another tenant's event does not move the case", async () => {
    const applicationId = await submit(tenantA);
    const warn = warnings();
    decide(tenantB, applicationId, 'approved', terms);
    await waitFor(() => warn.mock.calls.length > 0);
    expect(await caseOf(tenantA, applicationId)).toMatchObject({
      stage: 'submitted',
      offeredAmount: null,
      offeredTenorMonths: null,
    });
    expect(await caseOf(tenantB, applicationId)).toBeNull();
  });

  it('Each transition logs a System activity with stage before and after', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA, { channel: 'mobile' });
    decide(tenantA, applicationId, 'approved');
    await waitForStage(tenantA, applicationId, 'offer');
    const { id } = (await caseOf(tenantA, applicationId))!;
    const res = await get(`/v1/cases/${id}`, token);
    expect(res.status).toBe(200);
    expect(res.body.activity).toEqual([
      {
        actor: 'System',
        action: 'Application submitted from mobile app',
        occurredAt: expect.any(String),
        stageBefore: null,
        stageAfter: 'submitted',
      },
      {
        actor: 'System',
        action: 'Approved; offer ready',
        occurredAt: expect.any(String),
        stageBefore: 'submitted',
        stageAfter: 'offer',
      },
    ]);
  });

  it('Booking steps name the maker and the checker', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA);
    decide(tenantA, applicationId, 'approved');
    await waitForStage(tenantA, applicationId, 'offer');
    bus.publish('AgreementSigned', tenantA, { applicationId, agreementId: 'a' });
    await waitForStage(tenantA, applicationId, 'booking');
    bus.publish('BookingSubmitted', tenantA, {
      applicationId,
      bookingId: 'b',
      makerName: 'Synthetic Maker',
    });
    bus.publish('LoanBooked', tenantA, {
      applicationId,
      bookingId: 'b',
      coreLoanReference: 'c',
      checkerName: 'Synthetic Checker',
    });
    await waitForStage(tenantA, applicationId, 'disbursed');
    const { id } = (await caseOf(tenantA, applicationId))!;
    const { activity } = (await get(`/v1/cases/${id}`, token)).body as {
      activity: { actor: string }[];
    };
    expect(activity.slice(-2)).toEqual([
      {
        actor: 'Synthetic Maker',
        action: 'Booking submitted for checker',
        occurredAt: expect.any(String),
        stageBefore: 'booking',
        stageAfter: 'pending_checker',
      },
      {
        actor: 'Synthetic Checker',
        action: 'Loan booked in core',
        occurredAt: expect.any(String),
        stageBefore: 'pending_checker',
        stageAfter: 'disbursed',
      },
    ]);
    expect(activity.slice(0, -2).every((a) => a.actor === 'System')).toBe(true);
  });

  it('Staff-assisted creation names the staff user', async () => {
    const token = await officerOf(tenantA);
    const applicationId = await submit(tenantA, {
      channel: 'branch',
      assistedByName: 'Synthetic Assisting Officer',
    });
    const { id } = (await caseOf(tenantA, applicationId))!;
    const res = await get(`/v1/cases/${id}`, token);
    expect(res.status).toBe(200);
    expect(res.body.activity[0]).toEqual({
      actor: 'Synthetic Assisting Officer',
      action: 'Application submitted from branch',
      occurredAt: expect.any(String),
      stageBefore: null,
      stageAfter: 'submitted',
    });
  });

  it('Open list excludes closed cases', async () => {
    const res = await get('/v1/cases', await signIn('officer'));
    expect(res.status).toBe(200);
    expect((res.body as CaseBody[]).map((c) => [c.displayName, c.stage])).toEqual(
      expect.arrayContaining([
        ['Synthetic Applicant One', 'submitted'],
        ['Synthetic Applicant Two', 'review'],
        ['Synthetic Applicant Three', 'offer'],
        ['Synthetic Applicant Eleven', 'booking'],
      ]),
    );
    for (const c of res.body as CaseBody[])
      expect(['declined', 'disbursed']).not.toContain(c.stage);
  });

  it('All list returns every case', async () => {
    const res = await get('/v1/cases?status=all', await signIn('officer'));
    expect(res.status).toBe(200);
    const seeded = (res.body as CaseBody[]).filter((c) =>
      c.displayName.startsWith('Synthetic Applicant'),
    );
    expect(seeded.map((c) => [c.displayName, c.stage]).sort()).toEqual([...SEEDED].sort());
    const times = seeded.map((c) => Date.parse(c.submittedAt));
    expect(times).toEqual([...times].sort((x, y) => y - x));
  });

  it('Unknown status is refused', async () => {
    expectProblem(await get('/v1/cases?status=pending', await signIn('officer')), 400);
  });

  it('The collections role gets 403', async () => {
    const token = await signIn('collections');
    const seeded = (await db.getRepository(Case).findOneBy({ displayName: SEEDED[0][0] }))!;
    expectProblem(await get('/v1/cases', token), 403);
    expectProblem(await get(`/v1/cases/${seeded.id}`, token), 403);
  });

  it('Unauthenticated case request is refused', async () => {
    const seeded = (await db.getRepository(Case).findOneBy({ displayName: SEEDED[0][0] }))!;
    expectProblem(await get('/v1/cases'), 401);
    expectProblem(await get(`/v1/cases/${seeded.id}`), 401);
  });

  it("Another tenant's cases are never listed", async () => {
    const applicationId = await submit(tenantB);
    const { id } = (await caseOf(tenantB, applicationId))!;
    const token = await officerOf(tenantA);
    const res = await get('/v1/cases?status=all', token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expectProblem(await get(`/v1/cases/${id}`, token), 404);
  });

  it('Unknown case returns 404', async () => {
    expectProblem(await get(`/v1/cases/${randomUUID()}`, await signIn('officer')), 404);
  });

  it('Demo seed runs again without duplicate cases', async () => {
    await seedDemoData(db);
    const res = await get('/v1/cases?status=all', await signIn('officer'));
    for (const [name] of SEEDED) expect(names(res.body).filter((n) => n === name)).toHaveLength(1);
  });
});
