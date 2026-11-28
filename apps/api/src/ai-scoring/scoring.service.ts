import { Injectable } from '@nestjs/common';
import { Decimal } from '../common/money';
import { scoreColdStart, type ScoreResult, type ScoringInput } from './cold-start-scorecard';

/** A missing or invalid scoring fact. A caller bug, not a borrower error. */
export class ScoringInputInvalid extends Error {
  constructor(
    readonly field: keyof ScoringInput,
    problem: string,
  ) {
    super(`${field} ${problem}`);
    this.name = 'ScoringInputInvalid';
  }
}

const isWhole = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min;

function check(input: Partial<ScoringInput>): asserts input is ScoringInput {
  const fail = (field: keyof ScoringInput, problem: string) => {
    throw new ScoringInputInvalid(field, problem);
  };
  for (const field of [
    'bureauScore',
    'bureauFile',
    'debtToIncome',
    'requestedAmount',
    'tenorMonths',
    'employmentMonths',
  ] as const)
    if (input[field] === undefined) fail(field, 'is required');

  const { bureauScore, bureauFile, debtToIncome, requestedAmount } = input;
  if (!['full', 'thin', 'none'].includes(bureauFile as string))
    fail('bureauFile', 'must be full, thin or none');
  if (bureauFile === 'full' && !(isWhole(bureauScore, 300) && (bureauScore as number) <= 850))
    fail('bureauScore', 'must be a whole number from 300 to 850 when bureauFile is full');
  if (bureauFile !== 'full' && bureauScore !== null)
    fail('bureauScore', 'must be null unless bureauFile is full');
  if (!Decimal.isDecimal(debtToIncome) || !debtToIncome.isFinite() || debtToIncome.isNeg())
    fail('debtToIncome', 'must be a Decimal of at least 0');
  if (
    !Decimal.isDecimal(requestedAmount) ||
    !requestedAmount.isFinite() ||
    !requestedAmount.gt(0) ||
    requestedAmount.decimalPlaces() > 2
  )
    fail('requestedAmount', 'must be a positive Decimal with at most 2 decimals');
  if (!isWhole(input.tenorMonths, 1)) fail('tenorMonths', 'must be a whole number of at least 1');
  if (!isWhole(input.employmentMonths, 0))
    fail('employmentMonths', 'must be a whole number of at least 0');
}

/** Scores an application (LND-AIS-001). Pure and deterministic: same facts, same result. */
@Injectable()
export class ScoringService {
  score(input: ScoringInput): ScoreResult {
    check(input);
    return scoreColdStart(input);
  }
}
