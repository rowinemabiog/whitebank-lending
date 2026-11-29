import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EventBus, type DomainEvent } from '../src/common/events';
import { money } from '../src/common/money';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1, seedDemoData } from '../src/db/seed';
import { DecisionsService } from '../src/decisioning';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { Agreement, LoanDocument } from '../src/documents/agreement.entity';
import { Application } from '../src/intake/application.entity';
import { hashToken } from '../src/platform/auth';
import { ChannelClient } from '../src/platform/channel-client.entity';
import { StaffUser } from '../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Offer } from '../src/self-service/offer.entity';
import { Case } from '../src/workflow/case.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const DISCLOSURE = 'TIL-PH-2026.1';
const ACCEPT = { acknowledged: true, disclosureVersion: DISCLOSURE, channel: 'mobile' };
const BANNER = 'SIMULATED: not a legal document';
const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
const NAMES = ['loan-agreement.html', 'disclosure-statement.html', 'promissory-note.html'];

const applicationBody = () => ({
  productCode: 'PL',
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '78000.00',
  applicant: { fullName: 'Synthetic Applicant F1', birthDate: '1988-04-12' },
  disbursementAccountRef: 'SYN-ACCT-F1-0001',
  channel: 'mobile',
  consents: [
    { type: 'credit_check', termsVersion: 'CC-2026.1' },
    { type: 'data_processing', termsVersion: 'DP-2026.1' },
    { type: 'terms', termsVersion: 'TC-2026.1' },
  ],
});

const sha256 = (content: string) => createHash('sha256').update(content, 'utf8').digest('hex');
const visibleText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

interface DocumentBody {
  id: string;
  name: string;
  templateVersion: string;
  status: string;
  providerMode: string;
  sha256: string;
  verified: boolean;
  content: string;
}
interface DocumentsBody {
  documents: DocumentBody[];
  certificate: {
    envelopeId: string;
    signerRef: string;
    signedAt: string;
    providerMode: string;
    documents: { name: string; sha256: string }[];
  } | null;
}

type Tenant = { tenantId: string; token: string; officer: string };
type Caller = { token: string; customerRef: string };

describe('documents-loan-agreement', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  let decisions: DecisionsService;
  let shared: Tenant;
  const tenants: string[] = [];
  const signed: DomainEvent<'AgreementSigned'>[] = [];

  // Every request counts against the global throttle (100 a minute), so tests share a tenant and poll the database.
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
    decisions = app.get(DecisionsService);
    bus.on('AgreementSigned', 'test.documents', (e) => signed.push(e));
    shared = await tenant();
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    // The triggers refuse DELETE; lifting them inside one transaction hides that from other sessions.
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "loan_documents" DISABLE TRIGGER "loan_documents_immutable"');
      await tx.getRepository(LoanDocument).delete(where);
      await tx.query('ALTER TABLE "loan_documents" ENABLE TRIGGER "loan_documents_immutable"');
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    for (const entity of [
      Agreement,
      Offer,
      RuleSet,
      Application,
      LoanProduct,
      Case,
      ChannelClient,
      StaffUser,
    ])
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

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.type).toBe('application/problem+json');
  };

  async function tenant(): Promise<Tenant> {
    const tenantId = randomUUID();
    tenants.push(tenantId);
    const { identifiers } = await db.getRepository(LoanProduct).insert({
      tenantId,
      code: 'PL',
      version: 1,
      name: 'Personal loan',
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
    const username = `u-${randomUUID()}`;
    await db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName: 'Synthetic user',
      title: 'Loan officer',
      unit: 'Synthetic branch',
      roles: ['officer'],
    });
    const session = await http().post('/v1/auth/sessions').send({ username });
    expect(session.status).toBe(201);
    return {
      tenantId,
      token: res.body.access_token as string,
      officer: session.body.token as string,
    };
  }

  const submit = async ({ token, customerRef }: Caller): Promise<string> => {
    const res = await http()
      .post('/v1/applications')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef)
      .send(applicationBody());
    expect(res.status).toBe(201);
    return res.body.id as string;
  };

  const accept = async ({ token, customerRef }: Caller, applicationId: string) => {
    const res = await http()
      .post(`/v1/applications/${applicationId}/offer/acceptance`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef)
      .send(ACCEPT);
    expect(res.status).toBe(201);
  };

  const sign = ({ token, customerRef }: Caller, applicationId: string) =>
    http()
      .post(`/v1/applications/${applicationId}/signature`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Customer-Ref', customerRef);

  const list = async (officer: string, caseId: string): Promise<DocumentsBody> => {
    const res = await http().get(`/v1/cases/${caseId}/documents`).auth(officer, { type: 'bearer' });
    expect(res.status).toBe(200);
    return res.body as DocumentsBody;
  };

  const agreementOf = (tenantId: string, applicationId: string) =>
    db.getRepository(Agreement).findOneBy({ tenantId, applicationId });

  const signedFor = (tenantId: string, applicationId: string) =>
    signed.filter((e) => e.tenantId === tenantId && e.payload.applicationId === applicationId);

  const f1WithOffer = async (t: Tenant = shared, customerRef = 'SYN-F1-PRIME') => {
    const borrower = { token: t.token, customerRef };
    const applicationId = await submit(borrower);
    await waitFor(
      async () =>
        (await db.getRepository(Offer).findOneBy({ tenantId: t.tenantId, applicationId }))
          ?.installment,
    );
    const caseId = (await waitFor(() =>
      db.getRepository(Case).findOneBy({ tenantId: t.tenantId, applicationId }),
    ))!.id;
    return { ...t, borrower, applicationId, caseId };
  };

  const f1Sent = async (t: Tenant = shared) => {
    const f1 = await f1WithOffer(t);
    await accept(f1.borrower, f1.applicationId);
    await waitFor(async () => (await agreementOf(f1.tenantId, f1.applicationId))?.envelopeId);
    return f1;
  };

  it('Acceptance produces three documents with the synthetic terms merged in', async () => {
    const { officer, caseId, applicationId } = await f1Sent();

    const { documents, certificate } = await list(officer, caseId);

    expect(documents.map((d) => d.name)).toEqual(NAMES);
    expect(certificate).toBeNull();
    for (const d of documents) {
      expect(d).toMatchObject({ status: 'sent', providerMode: 'simulated' });
      expect(d.templateVersion).toMatch(/^[a-z-]+@\d+$/);
      expect(d.sha256).toMatch(/^[0-9a-f]{64}$/);
      for (const text of [
        'Synthetic Applicant F1',
        applicationId,
        'Personal loan',
        '150,000.00',
        '24 months',
        '14.40%',
      ])
        expect(d.content).toContain(text);
    }
  });

  it('A second acceptance event does not generate again', async () => {
    const { tenantId, officer, caseId, applicationId } = await f1Sent();
    const before = (await list(officer, caseId)).documents;

    bus.publish('OfferAccepted', tenantId, {
      applicationId,
      offerId: randomUUID(),
      acceptedTerms: { amount: money('150000.00'), tenorMonths: 24, annualRate: money('14.40') },
    });
    await settle();

    const after = (await list(officer, caseId)).documents;
    expect(after.map(({ id, sha256 }) => ({ id, sha256 }))).toEqual(
      before.map(({ id, sha256 }) => ({ id, sha256 })),
    );
  });

  it('Simulated documents carry the simulated label', async () => {
    const { officer, caseId } = await f1Sent();

    const { documents } = await list(officer, caseId);

    expect(documents).toHaveLength(3);
    for (const d of documents) {
      expect(d.providerMode).toBe('simulated');
      expect(visibleText(d.content).startsWith(BANNER)).toBe(true);
    }
  });

  it("Disclosure statement shows core's figures and a 24-line schedule", async () => {
    const { officer, caseId } = await f1Sent();

    const { documents } = await list(officer, caseId);

    const disclosure = documents.find((d) => d.name === 'disclosure-statement.html')!.content;
    const row = (label: string) =>
      new RegExp(`<tr><th>${label}</th><td>([^<]*)</td></tr>`).exec(disclosure)?.[1];
    expect(row('Monthly installment')).toBe('PHP 8,050.00');
    expect(row('Total interest')).toBe('PHP 43,200.00');
    expect(row('Fee')).toBe('PHP 1,500.00');
    expect(row('Total cost of credit')).toBe('PHP 44,700.00');
    expect(row('Total repayable')).toBe('PHP 193,200.00');
    expect(row('Effective interest rate')).toBe('28.81% a year');
    expect(disclosure).toContain(DISCLOSURE);
    const lines = [
      ...disclosure.matchAll(/<tr><td>(\d+)<\/td>(?:<td>[^<]*<\/td>){3}<td>([^<]*)<\/td><\/tr>/g),
    ];
    expect(lines.map((m) => Number(m[1]))).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(lines[23][2]).toBe('0.00');
  });

  it('Hashes re-verify against the content and the certificate', async () => {
    const { officer, caseId, borrower, applicationId } = await f1Sent();
    expect((await sign(borrower, applicationId)).status).toBe(201);

    const { documents, certificate } = await list(officer, caseId);

    expect(documents).toHaveLength(3);
    for (const d of documents) {
      expect(d.verified).toBe(true);
      expect(d.sha256).toBe(sha256(d.content));
      expect(certificate!.documents.find((c) => c.name === d.name)?.sha256).toBe(d.sha256);
    }
  });

  it('A stored document cannot be changed or deleted', async () => {
    const { tenantId, officer, caseId, applicationId } = await f1Sent();
    const before = (await list(officer, caseId)).documents;
    const { id: agreementId } = (await agreementOf(tenantId, applicationId))!;

    await expect(
      db.query(
        `UPDATE "loan_documents" SET "content" = 'tampered' WHERE "tenant_id" = $1 AND "agreement_id" = $2`,
        [tenantId, agreementId],
      ),
    ).rejects.toThrow(/immutable/);
    await expect(
      db.query(`DELETE FROM "loan_documents" WHERE "tenant_id" = $1 AND "agreement_id" = $2`, [
        tenantId,
        agreementId,
      ]),
    ).rejects.toThrow(/immutable/);

    const after = (await list(officer, caseId)).documents;
    expect(after).toHaveLength(3);
    for (const [i, d] of after.entries()) {
      expect(d.verified).toBe(true);
      expect(d.sha256).toBe(before[i].sha256);
    }
  });

  it('Signing stores a certificate covering all three hashes and publishes AgreementSigned', async () => {
    const { tenantId, officer, caseId, borrower, applicationId } = await f1Sent();

    const res = await sign(borrower, applicationId);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ providerMode: 'simulated', signerRef: 'SYN-F1-PRIME' });
    expect(Number.isNaN(Date.parse(res.body.signedAt))).toBe(false);
    const { documents, certificate } = await list(officer, caseId);
    expect(res.body.documents).toEqual(
      documents.map((d) => ({ name: d.name, sha256: sha256(d.content) })),
    );
    expect(certificate).toEqual(res.body);
    for (const d of documents) expect(d.status).toBe('signed');
    await waitFor(() => signedFor(tenantId, applicationId).length || null);
    await settle();
    const [event, ...more] = signedFor(tenantId, applicationId);
    expect(more).toHaveLength(0);
    expect(event.payload.agreementId).toBe((await agreementOf(tenantId, applicationId))!.id);
  });

  it('Signing twice returns the same certificate', async () => {
    const { tenantId, borrower, applicationId } = await f1Sent();
    const first = await sign(borrower, applicationId);
    expect(first.status).toBe(201);

    const again = await sign(borrower, applicationId);

    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    await settle();
    expect(signedFor(tenantId, applicationId)).toHaveLength(1);
  });

  it('Signing before generation returns 409', async () => {
    const { tenantId, officer, caseId, borrower, applicationId } = await f1WithOffer();

    const res = await sign(borrower, applicationId);

    expectProblem(res, 409);
    expect((await list(officer, caseId)).documents).toEqual([]);
    await settle();
    expect(signedFor(tenantId, applicationId)).toHaveLength(0);
  });

  it('Signing after a lost envelope still succeeds', async () => {
    const { tenantId, officer, caseId, borrower, applicationId } = await f1Sent();
    await db
      .getRepository(Agreement)
      .update({ tenantId, applicationId }, { envelopeId: randomUUID() });

    const res = await sign(borrower, applicationId);

    expect(res.status).toBe(201);
    const { documents } = await list(officer, caseId);
    expect(res.body.documents).toEqual(documents.map((d) => ({ name: d.name, sha256: d.sha256 })));
    await settle();
    expect(signedFor(tenantId, applicationId)).toHaveLength(1);
  });

  it('Signing generates documents that are missing', async () => {
    const { tenantId, officer, caseId, borrower, applicationId } = await f1WithOffer();
    await db.query(
      `UPDATE "offers" SET "accepted_at" = now(), "acceptance_channel" = 'mobile', "accepted_disclosure_version" = $3 WHERE "tenant_id" = $1 AND "application_id" = $2`,
      [tenantId, applicationId, DISCLOSURE],
    );
    expect((await list(officer, caseId)).documents).toEqual([]);

    const res = await sign(borrower, applicationId);

    expect(res.status).toBe(201);
    const { documents } = await list(officer, caseId);
    expect(documents.map((d) => d.name)).toEqual(NAMES);
    for (const d of documents) expect(d).toMatchObject({ status: 'signed', verified: true });
    await waitFor(
      async () =>
        (await db.getRepository(Case).findOneBy({ tenantId, id: caseId }))?.stage === 'booking' ||
        null,
    );
  });

  it('E-signature outage returns 503 and signs nothing', async () => {
    const { tenantId, officer, token } = shared;
    const borrower = { token, customerRef: 'SYN-OUTAGE' };
    const applicationId = await submit(borrower);
    await waitFor(() => decisions.findByApplication(tenantId, applicationId));
    bus.publish('DecisionMade', tenantId, {
      applicationId,
      decisionRecordId: randomUUID(),
      outcome: 'approved',
      grade: 'A',
      recommendedTerms: { amount: money('150000.00'), tenorMonths: 24, annualRate: money('14.40') },
      reasonCodes: [],
    });
    await waitFor(
      async () =>
        (await db.getRepository(Offer).findOneBy({ tenantId, applicationId }))?.installment,
    );
    await accept(borrower, applicationId);
    await waitFor(() => agreementOf(tenantId, applicationId));
    await settle();
    const caseId = (await db.getRepository(Case).findOneBy({ tenantId, applicationId }))!.id;

    const res = await sign(borrower, applicationId);

    expectProblem(res, 503);
    const { documents, certificate } = await list(officer, caseId);
    expect(documents).toHaveLength(3);
    for (const d of documents) expect(d.status).toBe('generated');
    expect(certificate).toBeNull();
    await settle();
    expect(signedFor(tenantId, applicationId)).toHaveLength(0);
  });

  it('Another tenant or borrower cannot sign', async () => {
    const { tenantId, officer, caseId, token, applicationId } = await f1Sent();
    const other = await tenant();

    const responses = [
      await sign({ token: other.token, customerRef: 'SYN-F1-PRIME' }, applicationId),
      await sign({ token, customerRef: 'SYN-OTHER-001' }, applicationId),
    ];

    for (const res of responses) expectProblem(res, 404);
    for (const d of (await list(officer, caseId)).documents) expect(d.status).toBe('sent');
    await settle();
    expect(signedFor(tenantId, applicationId)).toHaveLength(0);
  });

  const signIn = async (username: string) => {
    const res = await http().post('/v1/auth/sessions').send({ username });
    expect(res.status).toBe(201);
    return res.body.token as string;
  };
  const seededCase = async (displayName: string) =>
    (await db.getRepository(Case).findOneBy({ tenantId: PHASE1_TENANT, displayName }))!;

  it('A case without documents returns an empty list', async () => {
    const { id } = await seededCase('Synthetic Applicant Three');

    expect(await list(await signIn('officer'), id)).toEqual({
      documents: [],
      certificate: null,
      uploads: [],
      statementAnalysis: null,
    });
  });

  it('A role without access gets 403 on case documents', async () => {
    const { id } = await seededCase('Synthetic Applicant Eleven');

    const res = await http()
      .get(`/v1/cases/${id}/documents`)
      .auth(await signIn('ops'), { type: 'bearer' });

    expectProblem(res, 403);
  });

  it("Another tenant's case documents return 404", async () => {
    const { id } = await seededCase('Synthetic Applicant Eleven');

    const res = await http()
      .get(`/v1/cases/${id}/documents`)
      .auth(shared.officer, { type: 'bearer' });

    expectProblem(res, 404);
  });

  it('Demo seed signs the F1 documents of Synthetic Applicant Eleven once', async () => {
    await seedDemoData(db);
    const signedAt = async () =>
      (
        await db.getRepository(Agreement).findBy({
          tenantId: PHASE1_TENANT,
          applicationId: In(
            (
              await db
                .getRepository(Case)
                .findBy({ tenantId: PHASE1_TENANT, displayName: 'Synthetic Applicant Eleven' })
            ).map((c) => c.applicationId),
          ),
        })
      ).map((a) => a.signedAt?.toISOString());
    const before = await signedAt();
    await seedDemoData(db);
    expect(await signedAt()).toEqual(before);

    const cases = await db
      .getRepository(Case)
      .findBy({ tenantId: PHASE1_TENANT, displayName: 'Synthetic Applicant Eleven' });
    expect(cases.map((c) => c.stage)).toEqual(['booking']);
    const { documents, certificate } = await list(await signIn('officer'), cases[0].id);
    expect(documents.map((d) => d.name)).toEqual(NAMES);
    for (const d of documents) expect(d).toMatchObject({ status: 'signed', verified: true });
    expect(certificate).toMatchObject({ signerRef: 'SYN-F1-PRIME', providerMode: 'simulated' });
    expect(
      await db.getRepository(Agreement).countBy({
        tenantId: PHASE1_TENANT,
        applicationId: cases[0].applicationId,
      }),
    ).toBe(1);
  });
});
