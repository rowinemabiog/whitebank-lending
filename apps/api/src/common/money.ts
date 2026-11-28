import { Matches, ValidationOptions } from 'class-validator';
import DecimalJs from 'decimal.js';
import type { ValueTransformer } from 'typeorm';

// The app's only Decimal (ADR-0003 R2). A clone, so nothing changes rounding for the whole process.
export const Decimal = DecimalJs.clone({ precision: 34, rounding: DecimalJs.ROUND_HALF_UP });
export type Decimal = DecimalJs;

export const money = (value: string): Decimal => new Decimal(value);

/** Exactly 2 decimals, rounded half up: the JSON form of an amount. */
export const formatMoney = (value: Decimal): string => value.toFixed(2);

export const formatAmount = (d: Decimal): string => {
  const [whole, cents] = d.toFixed(2).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
};

/** At least 2 decimals, keeping any further stored precision: the JSON form of a rate. */
export const formatRateKeepingPrecision = (d: Decimal) => d.toFixed(Math.max(2, d.decimalPlaces()));

/** A JSON decimal string with at most 16 integer digits (`numeric(18,2)`) and 2 decimals. `matches` accepts only strings, so JSON numbers fail. */
export const IsMoney = (options?: ValidationOptions) =>
  Matches(/^\d{1,16}(\.\d{1,2})?$/, {
    message:
      '$property must be a decimal string with at most 16 digits before and 2 after the point',
    ...options,
  });

/** For `numeric` columns: amounts `numeric(18,2)`, rates `numeric(9,6)`. `toFixed()` never uses exponent notation. */
export const numericTransformer: ValueTransformer = {
  to: (value?: Decimal | null) => (value == null ? value : value.toFixed()),
  from: (value?: string | null) => (value == null ? value : new Decimal(value)),
};
