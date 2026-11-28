import { validateSync } from 'class-validator';
import { Decimal, formatMoney, IsMoney, numericTransformer } from './money';

class Body {
  @IsMoney()
  amount!: unknown;
}

const valid = (amount: unknown) => validateSync(Object.assign(new Body(), { amount })).length === 0;

describe('money', () => {
  it('IsMoney accepts decimal strings with at most 2 decimals', () => {
    for (const amount of ['150000', '150000.5', '150000.00', '9999999999999999.99'])
      expect(valid(amount)).toBe(true);
  });

  it('IsMoney rejects numbers, negatives, exponents, extra digits or decimals and empty strings', () => {
    for (const amount of [150000, '-1', '1e5', '1.234', '', '99999999999999999'])
      expect(valid(amount)).toBe(false);
  });

  it('numericTransformer round-trips exactly, never uses exponent notation and passes null through', () => {
    expect(formatMoney(numericTransformer.from('150000.00'))).toBe('150000.00');
    expect(numericTransformer.to(numericTransformer.from('150000.00'))).toBe('150000');
    expect(numericTransformer.to(new Decimal('1e21'))).toBe('1000000000000000000000');
    expect(numericTransformer.to(null)).toBeNull();
    expect(numericTransformer.from(null)).toBeNull();
  });

  it('formatMoney rounds half up', () => {
    expect(formatMoney(new Decimal('0.005'))).toBe('0.01');
  });
});
