import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ScoringInput, ScoringInputInvalid, ScoringService } from '../src/ai-scoring';
import { REASONS } from '../src/ai-scoring/cold-start-scorecard';
import { AppModule } from '../src/app.module';
import { formatMoney, money } from '../src/common/money';
import { configureApp } from '../src/configure-app';

const F1: ScoringInput = {
  bureauScore: 780,
  bureauFile: 'full',
  debtToIncome: money('0.15'),
  requestedAmount: money('150000.00'),
  tenorMonths: 24,
  employmentMonths: 72,
};
const THIN: ScoringInput = {
  bureauScore: null,
  bureauFile: 'thin',
  debtToIncome: money('0.11'),
  requestedAmount: money('200000.00'),
  tenorMonths: 36,
  employmentMonths: 36,
};
const GRADE_E: ScoringInput = {
  bureauScore: 400,
  bureauFile: 'full',
  debtToIncome: money('0.55'),
  requestedAmount: money('50000.00'),
  tenorMonths: 48,
  employmentMonths: 6,
};

describe('ai-scoring-cold-start-scorecard', () => {
  let app: INestApplication;
  let scoring: ScoringService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    scoring = app.get(ScoringService);
  });

  afterAll(() => app.close());

  it('F1 prime facts score 742 grade A', () => {
    expect(scoring.score(F1)).toMatchObject({
      score: 742,
      grade: 'A',
      modelVersion: 'cold-start-v1',
    });
  });

  it('Thin file scores a lower grade with a limited credit history reason', () => {
    const result = scoring.score(THIN);
    expect(result).toMatchObject({ score: 610, grade: 'C' });
    expect(result.reasons[0]).toMatchObject({
      code: 'LIMITED_CREDIT_HISTORY',
      direction: 'negative',
      borrowerText: 'Limited credit history',
    });
  });

  it('Same facts give the same result', () => {
    const [a, b] = [scoring.score(F1), scoring.score(F1)];
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect([a.modelVersion, b.modelVersion]).toEqual(['cold-start-v1', 'cold-start-v1']);
  });

  it('F1 prime facts recommend the full request', () => {
    const result = scoring.score(F1);
    expect(result.probabilityOfDefault.toFixed(3)).toBe('0.018');
    expect(formatMoney(result.recommended!.amount)).toBe('150000.00');
    expect(result.recommended!.tenorMonths).toBe(24);
  });

  it('Grade C recommends half the request', () => {
    const { recommended } = scoring.score(THIN);
    expect(formatMoney(recommended!.amount)).toBe('100000.00');
    expect(recommended!.tenorMonths).toBe(36);
    expect(recommended!.amount.lt(THIN.requestedAmount)).toBe(true);
  });

  it('Request below a thousand pesos has no recommended terms', () => {
    expect(scoring.score({ ...F1, requestedAmount: money('800.00') })).toMatchObject({
      grade: 'A',
      recommended: null,
    });
  });

  it('Grade E has no recommended terms', () => {
    expect(scoring.score(GRADE_E)).toMatchObject({ score: 450, grade: 'E', recommended: null });
  });

  it('Missing fact fails with an error naming it', () => {
    const missing: Partial<ScoringInput> = { ...F1 };
    delete missing.debtToIncome;
    const error = (() => {
      try {
        scoring.score(missing as ScoringInput);
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(ScoringInputInvalid);
    expect(error).toMatchObject({ field: 'debtToIncome' });
    expect((error as Error).message).toContain('debtToIncome');
  });

  it('F1 prime facts give three positive reasons', () => {
    const { reasons } = scoring.score(F1);
    expect(reasons.map((r) => [r.code, r.direction])).toEqual([
      ['STRONG_CREDIT_RECORD', 'positive'],
      ['LOW_DEBT_TO_INCOME', 'positive'],
      ['STABLE_EMPLOYMENT', 'positive'],
    ]);
    for (const r of reasons) {
      expect(r.staffText).not.toBe('');
      expect(r.borrowerText).not.toBe('');
    }
  });

  it('Borrower text contains no feature names', () => {
    const banned = [...Object.keys(F1), ...Object.keys(REASONS)];
    for (const facts of [F1, THIN, GRADE_E])
      for (const { borrowerText } of scoring.score(facts).reasons) {
        expect(borrowerText).not.toMatch(/\d/);
        for (const word of banned)
          expect(borrowerText.toLowerCase()).not.toContain(word.toLowerCase());
      }
  });
});
