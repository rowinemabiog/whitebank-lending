import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus, type DomainEvent } from '../src/common/events';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1 } from '../src/db/seed';
import { DecisionsService } from '../src/decisioning';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { Application } from '../src/intake/application.entity';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case } from '../src/workflow/case.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const DISCLOSURE = 'TIL-PH-2026.1';
const ACCEPT = { acknowledged: true, disclosureVersion: DISCLOSURE, channel: 'mobile' };

const applicationBody = () => ({
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '78000.00',
  applicant: { fullName: 'Synthetic Applicant Ten', birthDate: '1995-01-01' },
  disbursementAccountRef: 'SYN-ACCT-0010',
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
});

describe('self-service-offer-acceptance', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  let decisions: DecisionsService;
  const tenants: string[] = [];
  const accepted: DomainEvent<'OfferAccepted'>[] = [];

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
    decisions = app.get(DecisionsService);
    bus.on('OfferAccepted', 'test.offers', (e) => accepted.push(e));
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    for (const entity of [Offer, RuleSet, Application, LoanProduct, Case, ChannelClient])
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
  const settle = () => new Promise((r) => setTimeout(r, 500));

  const tenant = async (coreProductCode = 'SIM-PL') => {
    const tenantId = randomUUID();
    tenants.push(tenantId);
    const { identifiers } = await db.getRepository(LoanProduct).insert({
      tenantId,
      code: 'PL',
      version: 1,
      name: 'Synthetic personal loan',
      coreProductCode,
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

  const f2Body = () => ({
    ...applicationBody(),
    amount: '200000.00',
    tenorMonths: 36,
    declaredMonthlyIncome: '56000.00',
    applicant: {
      fullName: 'Synthetic Counter-offer Borrower',
      birthDate: `${new Date().getUTCFullYear() - 27}-01-01`,
    },
  });

  const decided = (tenantId: string, applicationId: string) =>
    waitFor(() => decisions.findByApplication(tenantId, applicationId));

  const offerRow = (tenantId: string, applicationId: string) =>
    db.getRepository(Offer).findOneBy({ tenantId, applicationId });

  const getOffer = ({ token, customerRef }: Caller, applicationId: string) =>
    http()
      .get(`/v1/applications/${applicationId}/offer`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef);

  const accept = ({ token, customerRef }: Caller, applicationId: string, body: object) =>
    http()
      .post(`/v1/applications/${applicationId}/offer/acceptance`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef)
      .send(body);

  const acceptedFor = (tenantId: string, applicationId: string) =>
    accepted.filter((e) => e.tenantId === tenantId && e.payload.applicationId === applicationId);

  const approvedF1WithOffer = async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F1-PRIME' };
    const applicationId = await submit(borrower);
    await waitFor(async () => (await offerRow(tenantId, applicationId))?.installment);
    return { tenantId, token, borrower, applicationId };
  };

  it("F1 approval gets an offer with core's exact figures", async () => {
    const { borrower, applicationId } = await approvedF1WithOffer();

    const res = await getOffer(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: expect.any(String),
      applicationId,
      status: 'pending',
      providerMode: 'simulated',
      amount: '150000.00',
      tenorMonths: 24,
      annualRate: '14.40',
      installment: '8050.00',
      totalInterest: '43200.00',
      fee: '1500.00',
      totalCostOfCredit: '44700.00',
      totalRepayable: '193200.00',
      eir: '28.81',
      disclosureVersion: DISCLOSURE,
      offeredAt: expect.any(String),
      acceptance: null,
    });
  });

  it('A second approval does not replace the offer', async () => {
    const { tenantId, borrower, applicationId } = await approvedF1WithOffer();
    const first = (await getOffer(borrower, applicationId)).body;

    bus.publish('DecisionMade', tenantId, {
      applicationId,
      decisionRecordId: randomUUID(),
      outcome: 'approved',
      grade: 'A',
      recommendedTerms: { amount: money('100000.00'), tenorMonths: 12, annualRate: money('14.40') },
      reasonCodes: [],
    });
    await settle();
    bus.publish('CaseApproved', tenantId, {
      applicationId,
      approvedTerms: { amount: money('100000.00'), tenorMonths: 12, annualRate: money('14.40') },
    });
    await settle();

    const res = await getOffer(borrower, applicationId);
    expect(res.body).toMatchObject({ id: first.id, amount: '150000.00', tenorMonths: 24 });
  });

  it("An approver's counter-offer gets an offer at the approved terms", async () => {
    const { tenantId, token } = await tenant();
    const borrower = { token, customerRef: 'SYN-F2-THIN' };
    const applicationId = await submit(borrower, f2Body());
    await waitFor(
      async () =>
        (await db.getRepository(Case).findOneBy({ tenantId, applicationId }))?.stage === 'review',
    );
    bus.publish('CaseApproved', tenantId, {
      applicationId,
      approvedTerms: { amount: money('120000.00'), tenorMonths: 36, annualRate: money('19.20') },
    });
    await waitFor(async () => (await offerRow(tenantId, applicationId))?.installment);

    const res = await getOffer(borrower, applicationId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: expect.any(String),
      applicationId,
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
      disclosureVersion: DISCLOSURE,
      offeredAt: expect.any(String),
      acceptance: null,
    });
  });

  it('Referred and declined applications have no offer', async () => {
    const { tenantId, token } = await tenant();
    const fraud = { token, customerRef: 'SYN-FRAUD-HIGH' };
    const sanctions = { token, customerRef: 'SYN-F6-SANCTIONS' };
    const referredId = await submit(fraud);
    const declinedId = await submit(sanctions);
    expect((await decided(tenantId, referredId)).outcome).toBe('referred');
    expect((await decided(tenantId, declinedId)).outcome).toBe('declined');
    await settle();

    const referred = await getOffer(fraud, referredId);
    const declined = await getOffer(sanctions, declinedId);

    expect(referred.status).toBe(404);
    expect(referred.type).toBe('application/problem+json');
    expect(declined.status).toBe(404);
    expect(declined.type).toBe('application/problem+json');
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const unknown = await getOffer(fraud, id);
      expect(unknown.status).toBe(404);
      expect(unknown.type).toBe('application/problem+json');
    }
  });

  it('Another tenant or borrower cannot read or accept the offer', async () => {
    const { tenantId, token, applicationId } = await approvedF1WithOffer();
    const { token: otherToken } = await tenant();
    const otherTenant = { token: otherToken, customerRef: 'SYN-F1-PRIME' };
    const otherBorrower = { token, customerRef: 'SYN-OTHER-001' };

    const responses = [
      await getOffer(otherTenant, applicationId),
      await accept(otherTenant, applicationId, ACCEPT),
      await getOffer(otherBorrower, applicationId),
      await accept(otherBorrower, applicationId, ACCEPT),
    ];

    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.type).toBe('application/problem+json');
    }
    expect((await offerRow(tenantId, applicationId))?.acceptedAt).toBeNull();
    await settle();
    expect(acceptedFor(tenantId, applicationId)).toHaveLength(0);
  });

  it('Core outage returns 503 and records no acceptance', async () => {
    const { tenantId, token } = await tenant('SIM-OUTAGE');
    const borrower = { token, customerRef: 'SYN-CUST-OUTAGE' };
    const applicationId = await submit(borrower);
    await decided(tenantId, applicationId);
    bus.publish('DecisionMade', tenantId, {
      applicationId,
      decisionRecordId: randomUUID(),
      outcome: 'approved',
      grade: 'A',
      recommendedTerms: {
        amount: money('150000.00'),
        tenorMonths: 24,
        annualRate: money('14.40'),
      },
      reasonCodes: [],
    });
    await waitFor(() => offerRow(tenantId, applicationId));

    const read = await getOffer(borrower, applicationId);
    const acceptance = await accept(borrower, applicationId, ACCEPT);

    expect(read.status).toBe(503);
    expect(read.type).toBe('application/problem+json');
    expect(acceptance.status).toBe(503);
    expect(acceptance.type).toBe('application/problem+json');
    expect((await offerRow(tenantId, applicationId))?.acceptedAt).toBeNull();
    await settle();
    expect(acceptedFor(tenantId, applicationId)).toHaveLength(0);

    await db
      .getRepository(Offer)
      .update({ tenantId, applicationId }, { coreProductCode: 'SIM-PL' });
    const recovered = await getOffer(borrower, applicationId);
    expect(recovered.status).toBe(200);
    expect(recovered.body).toMatchObject({ status: 'pending', installment: '8050.00' });
    expect((await offerRow(tenantId, applicationId))?.installment?.toFixed(2)).toBe('8050.00');
  });

  it('Acceptance without acknowledgment is refused', async () => {
    const { tenantId, borrower, applicationId } = await approvedF1WithOffer();

    const refused = await accept(borrower, applicationId, { ...ACCEPT, acknowledged: false });
    const missing = await accept(borrower, applicationId, {
      disclosureVersion: DISCLOSURE,
      channel: 'mobile',
    });

    expect(refused.status).toBe(422);
    expect(refused.type).toBe('application/problem+json');
    expect(missing.status).toBe(422);
    expect(missing.type).toBe('application/problem+json');
    expect((await getOffer(borrower, applicationId)).body.status).toBe('pending');
    await settle();
    expect(acceptedFor(tenantId, applicationId)).toHaveLength(0);
  });

  it('Acceptance of another disclosure version is refused', async () => {
    const { tenantId, borrower, applicationId } = await approvedF1WithOffer();

    const res = await accept(borrower, applicationId, {
      ...ACCEPT,
      disclosureVersion: 'TIL-PH-2025.9',
    });

    expect(res.status).toBe(422);
    expect(res.type).toBe('application/problem+json');
    expect((await getOffer(borrower, applicationId)).body.status).toBe('pending');
    await settle();
    expect(acceptedFor(tenantId, applicationId)).toHaveLength(0);
  });

  it('Borrower accepts the offer', async () => {
    const { tenantId, borrower, applicationId } = await approvedF1WithOffer();

    const res = await accept(borrower, applicationId, ACCEPT);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      acceptedAt: expect.any(String),
      channel: 'mobile',
      disclosureVersion: DISCLOSURE,
    });
    const offer = (await getOffer(borrower, applicationId)).body;
    expect(offer.status).toBe('accepted');
    expect(offer.acceptance).toEqual(res.body);
    const [event, ...more] = await waitFor(() => {
      const events = acceptedFor(tenantId, applicationId);
      return events.length ? events : null;
    });
    expect(more).toHaveLength(0);
    expect(event.payload.offerId).toBe(offer.id);
    expect(event.payload.acceptedTerms.amount.toFixed(2)).toBe('150000.00');
    expect(event.payload.acceptedTerms.tenorMonths).toBe(24);
    expect(event.payload.acceptedTerms.annualRate.toFixed(2)).toBe('14.40');
  });

  it('Repeating the acceptance changes nothing', async () => {
    const { tenantId, borrower, applicationId } = await approvedF1WithOffer();
    const first = await accept(borrower, applicationId, ACCEPT);
    expect(first.status).toBe(201);

    const again = await accept(borrower, applicationId, { ...ACCEPT, channel: 'web' });

    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    await settle();
    expect(acceptedFor(tenantId, applicationId)).toHaveLength(1);
  });
});
