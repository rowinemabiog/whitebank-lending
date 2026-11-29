import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus } from '../src/common/events';
import { money } from '../src/common/money';
import { AmlEscalation } from '../src/compliance/aml-escalation.entity';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1 } from '../src/db/seed';
import { DecisionsService } from '../src/decisioning';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { Application } from '../src/intake/application.entity';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case } from '../src/workflow/case.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const IN_REVIEW = {
  stage: 'in_review',
  message: 'Your application is being reviewed.',
  nextAction: null,
  reasons: [],
};

const applicationBody = (amount = '150000.00', tenorMonths = 24) => ({
  productCode: 'PL',
  amount,
  tenorMonths,
  declaredMonthlyIncome: '78000.00',
  applicant: { fullName: 'Synthetic Applicant Eleven', birthDate: '1995-01-01' },
  disbursementAccountRef: 'SYN-ACCT-0011',
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
});

describe('self-service-application-status', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  let decisions: DecisionsService;
  const tenants: string[] = [];

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
    decisions = app.get(DecisionsService);
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    await db.getRepository(AmlEscalation).delete(where);
    for (const entity of [Offer, RuleSet, Application, LoanProduct, Case, ChannelClient, StaffUser])
      await db.getRepository(entity).delete(where);
    await app.close();
  });

  const waitFor = async <T>(get: () => Promise<T> | T): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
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
    return { tenantId, token: res.body.access_token as string };
  };

  type Caller = { token: string; customerRef: string };

  const submit = async ({ token, customerRef }: Caller, body = applicationBody()) => {
    const res = await http()
      .post('/v1/applications')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef)
      .send(body);
    expect(res.status).toBe(201);
    return res.body.id as string;
  };

  const getStatus = ({ token, customerRef }: Caller, applicationId: string) =>
    http()
      .get(`/v1/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef);

  const statusAt = (caller: Caller, applicationId: string, stage: string) =>
    waitFor(async () => {
      const res = await getStatus(caller, applicationId);
      return res.body.stage === stage ? res : null;
    });

  const caseStage = (tenantId: string, applicationId: string) =>
    db.getRepository(Case).findOneBy({ tenantId, applicationId });

  const approvedF1 = async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F1-PRIME' };
    const applicationId = await submit(borrower);
    await statusAt(borrower, applicationId, 'offer_ready');
    return { tenantId, token, borrower, applicationId };
  };

  const declinedF6 = async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F6-SANCTIONS' };
    const applicationId = await submit(borrower, applicationBody('50000.00', 12));
    await statusAt(borrower, applicationId, 'declined');
    return { tenantId, borrower, applicationId };
  };

  it('A submitted application shows being reviewed', async () => {
    const { tenantId, token } = await tenant();
    const waiting = { token, customerRef: 'SYN-CUST-WAIT' };
    const { identifiers } = await db.getRepository(Application).insert({
      tenantId,
      customerRef: waiting.customerRef,
      productCode: 'PL',
      productVersion: 1,
      amount: money('150000.00'),
      tenorMonths: 24,
      declaredMonthlyIncome: money('78000.00'),
      fullName: 'Synthetic Applicant Twelve',
      birthDate: '1995-01-01',
      disbursementAccountRef: 'SYN-ACCT-0012',
      channel: 'mobile',
    });
    const waitingId = identifiers[0].id as string;
    const fraud = { token, customerRef: 'SYN-FRAUD-HIGH' };
    const referredId = await submit(fraud);
    expect((await waitFor(() => decisions.findByApplication(tenantId, referredId))).outcome).toBe(
      'referred',
    );
    await waitFor(async () => (await caseStage(tenantId, referredId))?.stage === 'review');

    const noCase = await getStatus(waiting, waitingId);
    const referred = await getStatus(fraud, referredId);

    expect(await caseStage(tenantId, waitingId)).toBeNull();
    expect(noCase.status).toBe(200);
    expect(noCase.body).toEqual({ applicationId: waitingId, ...IN_REVIEW });
    expect(referred.status).toBe(200);
    expect(referred.body).toEqual({ applicationId: referredId, ...IN_REVIEW });
  });

  it('An approved application shows its offer is ready', async () => {
    const { borrower, applicationId } = await approvedF1();

    const res = await getStatus(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      applicationId,
      stage: 'offer_ready',
      message: 'Your loan offer is ready.',
      nextAction: { code: 'review_offer', label: 'Review your offer' },
      reasons: [],
    });
  });

  it('A case waiting for an approver still shows being reviewed', async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F2-THIN' };
    const applicationId = await submit(borrower, {
      ...applicationBody('200000.00', 36),
      declaredMonthlyIncome: '56000.00',
      applicant: { fullName: 'Synthetic Referred Applicant', birthDate: '1999-01-01' },
    });
    const c = await waitFor(async () => {
      const found = await caseStage(tenantId, applicationId);
      return found?.stage === 'review' ? found : null;
    });
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic Officer One',
      title: 'Loan officer',
      unit: 'Synthetic unit',
      roles: ['officer'],
    });
    const staff = (await http().post('/v1/auth/sessions').send({ username })).body.token as string;
    const recommended = await http()
      .post(`/v1/cases/${c.id}/recommendation`)
      .auth(staff, { type: 'bearer' })
      .send({ decision: 'counter', amount: '100000.00', tenorMonths: 36, rationale: 'As the AI' });
    expect(recommended.status).toBe(201);
    expect((await caseStage(tenantId, applicationId))?.stage).toBe('approval');

    const res = await getStatus(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ applicationId, ...IN_REVIEW });
  });

  it('A staff decline shows the generic reason and no rationale', async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F2-THIN' };
    const applicationId = await submit(borrower, {
      ...applicationBody('200000.00', 36),
      declaredMonthlyIncome: '56000.00',
      applicant: { fullName: 'Synthetic Referred Applicant', birthDate: '1999-01-01' },
    });
    const c = await waitFor(async () => {
      const found = await caseStage(tenantId, applicationId);
      return found?.stage === 'review' ? found : null;
    });
    const staffToken = async (roles: string[]) => {
      const username = `u-${randomUUID()}`;
      await db.getRepository(StaffUser).insert({
        tenantId,
        username,
        displayName: 'Synthetic Staff One',
        title: 'Synthetic title',
        unit: 'Synthetic unit',
        roles,
      });
      return (await http().post('/v1/auth/sessions').send({ username })).body.token as string;
    };
    const recommended = await http()
      .post(`/v1/cases/${c.id}/recommendation`)
      .auth(await staffToken(['officer']), { type: 'bearer' })
      .send({ decision: 'decline', reasonCode: 'HIGHER_RISK', rationale: 'Obligations too high' });
    expect(recommended.status).toBe(201);
    const declined = await http()
      .post(`/v1/cases/${c.id}/approval`)
      .auth(await staffToken(['approver']), { type: 'bearer' })
      .send({ action: 'decline' });
    expect(declined.status).toBe(201);

    const res = await getStatus(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      applicationId,
      stage: 'declined',
      message: "We're sorry, we can't approve your application at this time.",
      nextAction: null,
      reasons: [
        {
          code: 'POLICY_REQUIREMENTS_NOT_MET',
          text: 'Your application does not meet our current lending requirements.',
        },
      ],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/Obligations too high|HIGHER_RISK/);
  });

  it('An open document request asks the borrower to upload statements', async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F2-THIN' };
    const applicationId = await submit(borrower, {
      ...applicationBody('200000.00', 36),
      declaredMonthlyIncome: '56000.00',
      applicant: { fullName: 'Synthetic Referred Applicant', birthDate: '1999-01-01' },
    });
    const c = await waitFor(async () => {
      const found = await caseStage(tenantId, applicationId);
      return found?.stage === 'review' ? found : null;
    });
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic Officer One',
      title: 'Loan officer',
      unit: 'Synthetic unit',
      roles: ['officer'],
    });
    const staff = (await http().post('/v1/auth/sessions').send({ username })).body.token as string;
    const requested = await http()
      .post(`/v1/cases/${c.id}/document-requests`)
      .auth(staff, { type: 'bearer' })
      .send({ documentType: 'bank_statements' });
    expect(requested.status).toBe(201);

    const res = await getStatus(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      applicationId,
      stage: 'in_review',
      message: 'We need a few more documents to review your application.',
      nextAction: {
        code: 'upload_bank_statements',
        label: 'Upload your last 3 months of bank statements',
      },
      reasons: [],
    });
  });

  it('An accepted offer moves the status through to disbursed', async () => {
    const { tenantId, borrower, applicationId } = await approvedF1();
    await waitFor(
      async () =>
        (await db.getRepository(Offer).findOneBy({ tenantId, applicationId }))?.installment,
    );
    const accepted = await http()
      .post(`/v1/applications/${applicationId}/offer/acceptance`)
      .set('Authorization', `Bearer ${borrower.token}`)
      .set('X-Customer-Ref', borrower.customerRef)
      .send({ acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'mobile' });
    expect(accepted.status).toBe(201);

    const signing = await statusAt(borrower, applicationId, 'signing');
    bus.publish('AgreementSigned', tenantId, { applicationId, agreementId: randomUUID() });
    await waitFor(async () => (await caseStage(tenantId, applicationId))?.stage === 'booking');
    const booking = await getStatus(borrower, applicationId);
    const bookingId = randomUUID();
    bus.publish('BookingSubmitted', tenantId, {
      applicationId,
      bookingId,
      makerName: 'Synthetic Maker',
    });
    await waitFor(
      async () => (await caseStage(tenantId, applicationId))?.stage === 'pending_checker',
    );
    const checker = await getStatus(borrower, applicationId);
    bus.publish('LoanBooked', tenantId, {
      applicationId,
      bookingId,
      coreLoanReference: 'SIM-LN-0001',
      checkerName: 'Synthetic Checker',
    });
    const disbursed = await statusAt(borrower, applicationId, 'disbursed');

    expect(signing.body).toEqual({
      applicationId,
      stage: 'signing',
      message: 'You accepted your offer.',
      nextAction: { code: 'sign_agreement', label: 'Sign your loan agreement' },
      reasons: [],
    });
    for (const res of [booking, checker])
      expect(res.body).toEqual({
        applicationId,
        stage: 'preparing_loan',
        message: "We're setting up your loan.",
        nextAction: null,
        reasons: [],
      });
    expect(disbursed.body).toEqual({
      applicationId,
      stage: 'disbursed',
      message: 'Your loan has been released to your account.',
      nextAction: null,
      reasons: [],
    });
  });

  it('F6 decline shows a respectful message and reason', async () => {
    const { borrower, applicationId } = await declinedF6();

    const res = await getStatus(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      applicationId,
      stage: 'declined',
      message: "We're sorry, we can't approve your application at this time.",
      nextAction: null,
      reasons: [
        {
          code: 'POLICY_REQUIREMENTS_NOT_MET',
          text: 'Your application does not meet our current lending requirements.',
        },
      ],
    });
  });

  it('Status holds no score, grade or sanctions wording', async () => {
    const approved = await approvedF1();
    const declined = await declinedF6();

    const responses = [
      await getStatus(approved.borrower, approved.applicationId),
      await getStatus(declined.borrower, declined.applicationId),
    ];

    for (const res of responses) {
      expect(res.status).toBe(200);
      for (const word of ['score', 'grade', 'sanction', 'aml', 'ofac', 'screening'])
        expect(res.text.toLowerCase()).not.toContain(word);
    }
  });

  it('Another tenant or borrower cannot read the status', async () => {
    const { token, applicationId } = await approvedF1();
    const { token: otherToken } = await tenant();

    const responses = [
      await getStatus({ token: otherToken, customerRef: 'SYN-F1-PRIME' }, applicationId),
      await getStatus({ token, customerRef: 'SYN-OTHER-001' }, applicationId),
    ];

    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.type).toBe('application/problem+json');
    }
  });

  it('Unknown application returns 404', async () => {
    const { token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F1-PRIME' };

    for (const id of [randomUUID(), 'not-a-uuid']) {
      const res = await getStatus(borrower, id);
      expect(res.status).toBe(404);
      expect(res.type).toBe('application/problem+json');
    }
  });
});
