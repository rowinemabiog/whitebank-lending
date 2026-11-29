import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import type { ReasonCode, ScoreResult } from '../src/ai-scoring';
import { REASONS } from '../src/ai-scoring/cold-start-scorecard';
import { AppModule } from '../src/app.module';
import { EventBus, type DomainEvent, type DomainEvents } from '../src/common/events';
import { formatMoney, money } from '../src/common/money';
import { AmlEscalation } from '../src/compliance/aml-escalation.entity';
import { configureApp } from '../src/configure-app';
import { PL_RULE_SET_V1 } from '../src/db/seed';
import { DecisionsService, type CheckCategory, type Facts } from '../src/decisioning';
import { DecisionRecord, RuleSet } from '../src/decisioning/decision.entity';
import { isRuleSetParameters } from '../src/decisioning/evaluate';
import { LoanProduct, LoanProductRate } from '../src/products/loan-product.entity';
import { Case } from '../src/workflow/case.entity';

const PL_V1_RATES = { A: '14.40', B: '16.80', C: '19.20', D: '21.60', E: '24.00' };
const DISPLAY_NAME = 'Synthetic Applicant Nine';
const CATEGORIES: CheckCategory[] = ['credit-bureau', 'kyc', 'aml', 'fraud', 'income-verification'];

const PASSING: Facts = {
  asOf: '2026-11-28',
  ageYears: 31,
  amount: '150000.00',
  tenorMonths: 24,
  declaredMonthlyIncome: '78000.00',
  verifiedMonthlyIncome: '78000.00',
  employmentMonths: 72,
  bureauFile: 'full',
  bureauScore: 780,
  monthlyInstallments: '4500.00',
  worstDelinquencyDays: 0,
  debtToIncome: '0.0577',
  incomeMismatch: '0',
  amlMatchLists: [],
  fraudRisk: 'low',
  kycOutcome: 'pass',
};

const scoreOf = (score: number, negatives: ReasonCode[] = []): ScoreResult => ({
  score,
  grade: score >= 740 ? 'A' : score >= 700 ? 'B' : score >= 600 ? 'C' : 'D',
  probabilityOfDefault: money('0.050'),
  recommended: null,
  reasons: negatives.map((code) => ({
    code,
    direction: 'negative',
    staffText: code,
    borrowerText: REASONS[code],
  })),
  modelVersion: 'cold-start-v1',
});

const bornAged = (age: number) => `${new Date().getUTCFullYear() - age}-01-01`;

describe('decisioning-decision-pipeline', () => {
  let app: INestApplication;
  let db: DataSource;
  let bus: EventBus;
  let decisions: DecisionsService;
  const tenants: string[] = [];
  const made: DomainEvent<'DecisionMade'>[] = [];
  const matches: DomainEvent<'ScreeningMatchFound'>[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    db = app.get(DataSource);
    bus = app.get(EventBus);
    decisions = app.get(DecisionsService);
    bus.on('DecisionMade', 'test.decisions', (e) => made.push(e));
    bus.on('ScreeningMatchFound', 'test.screening', (e) => matches.push(e));
  });

  afterAll(async () => {
    const where = { tenantId: In(tenants) };
    // The trigger refuses DELETE; lifting it inside one transaction hides that from other sessions.
    await db.transaction(async (tx) => {
      await tx.query('ALTER TABLE "decision_records" DISABLE TRIGGER "decision_records_immutable"');
      await tx.getRepository(DecisionRecord).delete(where);
      await tx.query('ALTER TABLE "decision_records" ENABLE TRIGGER "decision_records_immutable"');
    });
    await db.getRepository(RuleSet).delete(where);
    await db.getRepository(LoanProduct).delete(where);
    await db.getRepository(Case).delete(where);
    await db.getRepository(AmlEscalation).delete(where);
    await app.close();
  });

  const tenant = async ({
    automation = 'live',
    ruleSet = true,
  }: { automation?: LoanProduct['automation']; ruleSet?: boolean } = {}) => {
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
      automation,
    });
    await db.getRepository(LoanProductRate).insert(
      Object.entries(PL_V1_RATES).map(([grade, rate]) => ({
        productId: identifiers[0].id as string,
        tenantId,
        grade,
        annualRate: money(rate),
      })),
    );
    if (ruleSet)
      await db
        .getRepository(RuleSet)
        .insert({ tenantId, productCode: 'PL', version: 1, parameters: PL_RULE_SET_V1 });
    return tenantId;
  };

  const submit = (
    tenantId: string,
    applicantReference: string,
    over: Partial<DomainEvents['ApplicationSubmitted']> = {},
  ) => {
    const applicationId = over.applicationId ?? randomUUID();
    bus.publish('ApplicationSubmitted', tenantId, {
      applicationId,
      productCode: 'PL',
      productVersion: 1,
      amount: money('150000.00'),
      tenorMonths: 24,
      declaredMonthlyIncome: money('78000.00'),
      applicantReference,
      displayName: DISPLAY_NAME,
      birthDate: bornAged(31),
      channel: 'mobile',
      ...over,
    });
    return applicationId;
  };

  const waitFor = async <T>(get: () => Promise<T> | T): Promise<NonNullable<T>> => {
    for (let i = 0; i < 200; i++) {
      const value = await get();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('timed out');
  };

  const settle = () => new Promise((r) => setTimeout(r, 500));

  const madeFor = (tenantId: string, applicationId: string) =>
    made.filter((e) => e.tenantId === tenantId && e.payload.applicationId === applicationId);
  const matchesFor = (tenantId: string, applicationId: string) =>
    matches.filter((e) => e.tenantId === tenantId && e.payload.applicationId === applicationId);

  const decided = async (tenantId: string, applicationId: string) => {
    const event = await waitFor(() => madeFor(tenantId, applicationId)[0]);
    const record = (await decisions.findByApplication(tenantId, applicationId))!;
    return { record, event };
  };

  const rule = (record: DecisionRecord, id: string) =>
    record.ruleResults.find((r) => r.id === id)?.result;

  const evaluate = (
    facts: Partial<Facts>,
    score: ScoreResult,
    unavailable: CheckCategory[] = [],
  ) => {
    const scorer = jest.fn(() => score);
    const result = decisions.evaluate({
      parameters: PL_RULE_SET_V1,
      product: { automation: 'live', autoApprovalLimit: money('300000.00') },
      facts: { ...PASSING, ...facts },
      unavailable: unavailable.map((category) => ({ category, reason: 'outage' })),
      score: scorer,
    });
    return { ...result, scorer };
  };

  it('F1 prime persona is approved with score 742 and every rule passing', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F1-PRIME');
    const { record, event } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'approved', score: 742, grade: 'A' });
    expect(record.probabilityOfDefault!.toFixed(3)).toBe('0.018');
    expect(record.ruleResults).toHaveLength(9);
    expect(record.ruleResults.every((r) => r.result === 'pass')).toBe(true);

    expect(madeFor(t, applicationId)).toHaveLength(1);
    const p = event.payload;
    expect(p).toMatchObject({
      outcome: 'approved',
      grade: 'A',
      decisionRecordId: record.id,
      reasonCodes: [],
    });
    expect(formatMoney(p.recommendedTerms!.amount)).toBe('150000.00');
    expect(p.recommendedTerms!.tenorMonths).toBe(24);
    expect(formatMoney(p.recommendedTerms!.annualRate)).toBe('14.40');
  });

  it('Duplicate submission is decided once', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F1-PRIME');
    await decided(t, applicationId);

    submit(t, 'SYN-F1-PRIME', { applicationId });
    await settle();

    expect(await db.getRepository(DecisionRecord).countBy({ tenantId: t, applicationId })).toBe(1);
    expect(madeFor(t, applicationId)).toHaveLength(1);
  });

  it('Sanctions persona is declined by knockout, not scored, and escalated', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F6-SANCTIONS', {
      birthDate: bornAged(52),
      amount: money('50000.00'),
      tenorMonths: 12,
    });
    const { record, event } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'declined', score: null, grade: null });
    expect(rule(record, 'sanctions')).toBe('fail');
    expect(event.payload).toMatchObject({
      outcome: 'declined',
      grade: null,
      recommendedTerms: null,
      reasonCodes: ['POLICY_REQUIREMENTS_NOT_MET'],
    });
    const screening = matchesFor(t, applicationId);
    expect(screening).toHaveLength(1);
    expect(screening[0].payload).toEqual({
      applicationId,
      displayName: DISPLAY_NAME,
      screeningResultId: record.id,
      listType: 'sanctions',
      matches: [{ listName: 'OFAC SDN (simulated)', summary: '94% name match (synthetic)' }],
    });
  });

  it('Applicant over 65 is declined by knockout', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F1-PRIME', { birthDate: bornAged(66) });
    const { record, event } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'declined', score: null });
    expect(rule(record, 'age')).toBe('fail');
    expect(event.payload.reasonCodes).toEqual(['POLICY_REQUIREMENTS_NOT_MET']);
    expect(matchesFor(t, applicationId)).toHaveLength(0);
  });

  it('Delinquency of 90 days is an existing default', () => {
    const r = evaluate({ worstDelinquencyDays: 90 }, scoreOf(742));
    expect(r.ruleResults.find((x) => x.id === 'default')?.result).toBe('fail');
    expect(r.outcome).toBe('declined');
    expect(r.score).toBeNull();
    expect(r.scorer).not.toHaveBeenCalled();
  });

  it('Income-mismatch persona is referred for income mismatch', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-INCOME-MISMATCH', {
      declaredMonthlyIncome: money('85000.00'),
    });
    const { record, event } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'referred', score: 580 });
    expect(rule(record, 'income_mismatch')).toBe('fail');
    expect(event.payload).toMatchObject({
      outcome: 'referred',
      reasonCodes: [],
      recommendedTerms: null,
    });
  });

  it('A referral keeps the AI terms in its decision record only', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F2-THIN', {
      birthDate: bornAged(27),
      amount: money('200000.00'),
      tenorMonths: 36,
      declaredMonthlyIncome: money('56000.00'),
    });
    const { record, event } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'referred', grade: 'C', recommendedTenorMonths: 36 });
    expect(record.recommendedAmount?.toFixed(2)).toBe('100000.00');
    expect(record.recommendedAnnualRate?.toFixed(2)).toBe('19.20');
    expect(event.payload).toMatchObject({
      outcome: 'referred',
      reasonCodes: [],
      recommendedTerms: null,
    });
  });

  it('A score of 650 is referred', () => {
    const r = evaluate({}, scoreOf(650));
    expect(r.outcome).toBe('referred');
    expect(r.triggers.map((x) => x.code)).toEqual(['SCORE_IN_REFERRAL_BAND']);
  });

  it('Debt-to-income above 40% is referred', () => {
    const r = evaluate({ debtToIncome: '0.41' }, scoreOf(742));
    expect(r.outcome).toBe('referred');
    expect(r.ruleResults.find((x) => x.id === 'debt_to_income')?.result).toBe('fail');
  });

  it('Fraud persona is referred', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-FRAUD-HIGH');
    const { record } = await decided(t, applicationId);

    expect(record.outcome).toBe('referred');
    expect(rule(record, 'fraud_identity')).toBe('fail');
  });

  it('F2 thin-file persona is referred with a thin-file trigger in the referral band', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F2-THIN', {
      birthDate: bornAged(27),
      amount: money('200000.00'),
      tenorMonths: 36,
      declaredMonthlyIncome: money('56000.00'),
    });
    const { record } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'referred', score: 610, grade: 'C' });
    expect(rule(record, 'bureau_file')).toBe('fail');
    const others = record.ruleResults.filter((r) => r.id !== 'bureau_file');
    expect(others).toHaveLength(8);
    expect(others.every((r) => r.result === 'pass')).toBe(true);
    expect(record.triggers.map((tr) => tr.code)).toEqual(['THIN_FILE', 'SCORE_IN_REFERRAL_BAND']);
  });

  it('Unverified income is referred', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-NO-INCOME-RECORD');
    const { record } = await decided(t, applicationId);

    expect(record.outcome).toBe('referred');
    expect(rule(record, 'income_verified')).toBe('fail');
    expect(rule(record, 'bureau_file')).toBe('fail');
  });

  it('Amount above the auto-approval limit is referred', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F1-PRIME', { amount: money('350000.00') });
    const { record } = await decided(t, applicationId);

    expect(record.outcome).toBe('referred');
    expect(rule(record, 'auto_approval_limit')).toBe('fail');
    const others = record.ruleResults.filter((r) => r.id !== 'auto_approval_limit');
    expect(others).toHaveLength(8);
    expect(others.every((r) => r.result === 'pass')).toBe(true);
  });

  it('Shadow automation refers an application the rules would approve', async () => {
    const t = await tenant({ automation: 'shadow' });
    const applicationId = submit(t, 'SYN-F1-PRIME');
    const { record } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'referred', rulesOutcome: 'approved' });
    expect(record.triggers.map((x) => x.code)).toContain('AUTOMATION_NOT_LIVE');
  });

  it('Product without a rule set is referred', async () => {
    const t = await tenant({ ruleSet: false });
    const applicationId = submit(t, 'SYN-F1-PRIME');
    const { record } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'referred', score: null, ruleSetVersion: null });
    expect(record.triggers.map((x) => x.code)).toContain('NO_RULE_SET');
  });

  it('Outage refers the case instead of declining it', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-OUTAGE');
    const { record, event } = await decided(t, applicationId);

    expect(record).toMatchObject({ outcome: 'referred', score: null });
    expect(
      record.triggers.filter((x) => x.code === 'PROVIDER_UNAVAILABLE').map((x) => x.detail),
    ).toEqual(CATEGORIES.map((c) => `${c}: outage`));
    expect(event.payload.outcome).toBe('referred');
  });

  it('A sanctions match still declines when the bureau is unavailable', () => {
    const r = evaluate(
      {
        amlMatchLists: ['OFAC SDN (simulated)'],
        bureauFile: null,
        bureauScore: null,
        monthlyInstallments: null,
        worstDelinquencyDays: null,
        debtToIncome: null,
      },
      scoreOf(742),
      ['credit-bureau'],
    );
    expect(r.outcome).toBe('declined');
    expect(r.ruleResults.find((x) => x.id === 'sanctions')?.result).toBe('fail');
    expect(r.score).toBeNull();
    expect(r.scorer).not.toHaveBeenCalled();
  });

  it('Decision record carries versions and simulated labels', async () => {
    const t = await tenant();
    const birthDate = bornAged(31);
    const applicationId = submit(t, 'SYN-F1-PRIME', { birthDate });
    const { record } = await decided(t, applicationId);

    expect(record).toMatchObject({
      applicationId,
      productCode: 'PL',
      ruleSetVersion: 1,
      modelVersion: 'cold-start-v1',
    });
    for (const c of CATEGORIES)
      expect(record.checks[c]).toMatchObject({
        status: 'ok',
        providerMode: 'simulated',
      });
    expect(formatMoney(record.recommendedAmount!)).toBe('150000.00');
    expect(record.recommendedTenorMonths).toBe(24);
    expect(formatMoney(record.recommendedAnnualRate!)).toBe('14.40');
    const stored = JSON.stringify(record);
    expect(stored).not.toContain(DISPLAY_NAME);
    expect(stored).not.toContain(birthDate);
  });

  it('Decision record cannot be updated', async () => {
    const t = await tenant();
    const applicationId = submit(t, 'SYN-F1-PRIME');
    const { record } = await decided(t, applicationId);

    await expect(
      db.query(`UPDATE decision_records SET outcome = 'declined' WHERE id = $1`, [record.id]),
    ).rejects.toThrow();
    await expect(
      db.query(`DELETE FROM decision_records WHERE id = $1`, [record.id]),
    ).rejects.toThrow();
    expect(await decisions.findByApplication(t, applicationId)).toEqual(record);
  });

  it("Another tenant's record is never returned", async () => {
    const a = await tenant();
    const b = await tenant();
    const applicationId = submit(a, 'SYN-F1-PRIME');
    await decided(a, applicationId);

    expect(await decisions.findByApplication(a, applicationId)).toMatchObject({ applicationId });
    expect(await decisions.findByApplication(b, applicationId)).toBeNull();
  });

  it("Score below 600 declines with the score's negative reason codes", () => {
    const r = evaluate({}, scoreOf(580, ['WEAK_CREDIT_RECORD', 'SHORT_EMPLOYMENT']));
    expect(r.outcome).toBe('declined');
    expect(r.borrowerReasonCodes).toEqual(['WEAK_CREDIT_RECORD', 'SHORT_EMPLOYMENT']);
  });

  it('Rule set parameters missing a value are invalid', () => {
    const missing: Record<string, unknown> = { ...PL_RULE_SET_V1 };
    delete missing.minAge;
    expect(isRuleSetParameters(PL_RULE_SET_V1)).toBe(true);
    expect(isRuleSetParameters(missing)).toBe(false);
    expect(isRuleSetParameters({ ...PL_RULE_SET_V1, maxDebtToIncome: 0.4 })).toBe(false);
  });
});
