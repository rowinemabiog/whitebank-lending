import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { money } from '../../src/common/money';
import { AmlEscalation } from '../../src/compliance/aml-escalation.entity';
import { configureApp } from '../../src/configure-app';
import { PL_RULE_SET_V1, seedDemoData } from '../../src/db/seed';
import { Booking } from '../../src/booking/booking.entity';
import { RepaymentScheduleLine } from '../../src/booking/repayment-schedule-line.entity';
import { DecisionRecord, RuleSet } from '../../src/decisioning/decision.entity';
import { Agreement, LoanDocument } from '../../src/documents/agreement.entity';
import { ApplicationDocument, StatementAnalysisRecord } from '../../src/documents/statement.entity';
import { Application } from '../../src/intake/application.entity';
import { hashToken } from '../../src/platform/auth';
import { ChannelClient } from '../../src/platform/channel-client.entity';
import { StaffUser } from '../../src/platform/staff-identity.entity';
import { LoanProduct, LoanProductRate } from '../../src/products/loan-product.entity';
import { Offer } from '../../src/self-service/offer.entity';
import { Case, CaseDocumentRequest } from '../../src/workflow/case.entity';

const SECRET = 'synthetic-channel-secret-32chars';
const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
export const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
export const OFFICER_NAME = 'Synthetic Officer One';

export const pdf = (label = 'statement') => Buffer.from(`%PDF-1.4 synthetic ${label}`);

export interface Tenant {
  tenantId: string;
  channelToken: string;
  officerToken: string;
}

export interface Borrower {
  channelToken: string;
  customerRef: string;
}

export function statementWorld() {
  const w = {} as { app: INestApplication; db: DataSource };
  const tenants: string[] = [];
  const http = () => request(w.app.getHttpServer());

  beforeAll(async () => {
    process.env.IDENTITY_MODE = 'simulated';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    w.app = await configureApp(moduleRef.createNestApplication()).init();
    w.db = w.app.get(DataSource);
    await seedDemoData(w.db);
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    const db = w.db;
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "loan_documents" DISABLE TRIGGER "loan_documents_immutable"');
      await tx.getRepository(LoanDocument).delete(where);
      await tx.query('ALTER TABLE "loan_documents" ENABLE TRIGGER "loan_documents_immutable"');
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    for (const entity of [
      RepaymentScheduleLine,
      Booking,
      Agreement,
      AmlEscalation,
      ApplicationDocument,
      StatementAnalysisRecord,
      Offer,
      RuleSet,
      Application,
      LoanProduct,
      Case,
      ChannelClient,
      StaffUser,
    ])
      await db.getRepository(entity).delete(where);
    await w.app.close();
  });

  const waitFor = async <T>(get: () => Promise<T>): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };

  const signIn = async (username: string) =>
    (await http().post('/v1/auth/sessions').send({ username })).body.token as string;

  const staffOf = async (tenantId: string, roles: string[], displayName = OFFICER_NAME) => {
    const username = `u-${randomUUID()}`;
    await w.db.getRepository(StaffUser).insert({
      tenantId,
      username,
      displayName,
      title: 'Synthetic title',
      unit: 'Synthetic unit',
      roles,
    });
    return signIn(username);
  };

  const tenant = async (): Promise<Tenant> => {
    const tenantId = randomUUID();
    tenants.push(tenantId);
    const { identifiers } = await w.db.getRepository(LoanProduct).insert({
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
    await w.db.getRepository(LoanProductRate).insert(
      Object.entries(PL_V1_RATES).map(([grade, rate]) => ({
        productId: identifiers[0].id as string,
        tenantId,
        grade,
        annualRate: money(rate),
      })),
    );
    await w.db
      .getRepository(RuleSet)
      .insert({ tenantId, productCode: 'PL', version: 1, parameters: PL_RULE_SET_V1 });
    const clientId = `app-${randomUUID()}`;
    await w.db
      .getRepository(ChannelClient)
      .insert({ tenantId, clientId, secretHash: hashToken(SECRET) });
    const res = await http()
      .post('/v1/oauth/token')
      .auth(clientId, SECRET)
      .type('form')
      .send({ grant_type: 'client_credentials' });
    expect(res.status).toBe(200);
    return {
      tenantId,
      channelToken: res.body.access_token as string,
      officerToken: await staffOf(tenantId, ['officer']),
    };
  };

  const submitted = async (
    t: Tenant,
    customerRef: string,
    stage: Case['stage'],
    channel = 'web',
  ) => {
    const f1 = customerRef === 'SYN-F1-PRIME';
    const res = await http()
      .post('/v1/applications')
      .set('Authorization', `Bearer ${t.channelToken}`)
      .set('X-Customer-Ref', customerRef)
      .send({
        productCode: 'PL',
        amount: f1 ? '150000.00' : '200000.00',
        tenorMonths: f1 ? 24 : 36,
        declaredMonthlyIncome: f1 ? '78000.00' : '56000.00',
        applicant: {
          fullName: 'Synthetic Statement Applicant',
          birthDate: f1 ? '1995-01-01' : `${new Date().getUTCFullYear() - 27}-01-01`,
        },
        disbursementAccountRef: 'SYN-ACCT-0057',
        channel,
        consents: [
          { type: 'credit_check', termsVersion: 'CC-2026.1' },
          { type: 'data_processing', termsVersion: 'DP-2026.1' },
          { type: 'terms', termsVersion: 'TC-2026.1' },
        ],
      });
    expect(res.status).toBe(201);
    const applicationId = res.body.id as string;
    const c = await waitFor(async () => {
      const found = await w.db
        .getRepository(Case)
        .findOneBy({ tenantId: t.tenantId, applicationId });
      return found?.stage === stage ? found : null;
    });
    return {
      c,
      applicationId,
      borrower: { channelToken: t.channelToken, customerRef } as Borrower,
    };
  };

  const referred = (t: Tenant, customerRef = 'SYN-F2-THIN') => submitted(t, customerRef, 'review');

  const requestDocuments = (caseId: string, token: string, documentType = 'bank_statements') =>
    http()
      .post(`/v1/cases/${caseId}/document-requests`)
      .auth(token, { type: 'bearer' })
      .send({ documentType });

  const upload = (
    { channelToken, customerRef }: Borrower,
    applicationId: string,
    files: [name: string, content: Buffer][],
    type = 'bank_statements',
  ) => {
    let req = http()
      .post(`/v1/applications/${applicationId}/documents`)
      .set('Authorization', `Bearer ${channelToken}`)
      .set('X-Customer-Ref', customerRef)
      .field('type', type);
    for (const [name, content] of files)
      req = req.attach('files', content, { filename: name, contentType: 'application/pdf' });
    return req;
  };

  const detail = (caseId: string, token: string) =>
    http().get(`/v1/cases/${caseId}`).auth(token, { type: 'bearer' });

  const documents = (caseId: string, token: string) =>
    http().get(`/v1/cases/${caseId}/documents`).auth(token, { type: 'bearer' });

  const openRequests = (c: Case) =>
    w.db
      .getRepository(CaseDocumentRequest)
      .countBy({ tenantId: c.tenantId, caseId: c.id, status: 'open' });

  const storedDocuments = (tenantId: string, applicationId: string) =>
    w.db.getRepository(ApplicationDocument).countBy({ tenantId, applicationId });

  const seededCase = (displayName: string) =>
    w.db.getRepository(Case).findOneByOrFail({ tenantId: PHASE1_TENANT, displayName });

  const expectProblem = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  };

  return {
    w,
    http,
    signIn,
    staffOf,
    tenant,
    submitted,
    referred,
    requestDocuments,
    upload,
    detail,
    documents,
    openRequests,
    storedDocuments,
    seededCase,
    expectProblem,
  };
}
