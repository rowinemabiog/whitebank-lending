import { createHash } from 'node:crypto';
import { Decimal } from '../../common/money';
import { resolveMode } from '../provider-mode';
import { PERSONAS } from '../simulated/personas';
import {
  CoreBankingClient,
  CoreCustomer,
  CoreProductNotFound,
  CoreUnavailable,
  Disbursement,
  DisbursementRequest,
  LoanAccount,
  LoanAccountRequest,
  Quote,
  QuoteLine,
} from './core-banking';

const CORE_FIXED_HOLIDAYS_MMDD = new Set([
  '01-01',
  '04-09',
  '05-01',
  '06-12',
  '11-30',
  '12-25',
  '12-30',
]);

export function dueDates(valueDate: string, n: number): string[] {
  const [y, m, d] = valueDate.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const lastDay = new Date(Date.UTC(y, m + i + 1, 0)).getUTCDate();
    const due = new Date(Date.UTC(y, m + i, Math.min(d, lastDay)));
    const iso = () => due.toISOString().slice(0, 10);
    while (
      due.getUTCDay() === 0 ||
      due.getUTCDay() === 6 ||
      CORE_FIXED_HOLIDAYS_MMDD.has(iso().slice(5))
    )
      due.setUTCDate(due.getUTCDate() + 1);
    return iso();
  });
}

// Synthetic catalogue (LND-IH-007). SIM-OUTAGE is reserved: it always fails as unavailable.
const METHODS: Record<string, 'add-on' | 'annuity'> = { 'SIM-PL': 'add-on', 'SIM-HL': 'annuity' };

const reference = (prefix: string, key: string) =>
  `${prefix}-${createHash('sha256').update(key).digest('hex').slice(0, 10).toUpperCase()}`;

const round2 = (d: Decimal) => d.toDecimalPlaces(2);
// Rounded down, so the last line takes a small positive remainder and no balance goes negative.
const regularAddOnPrincipal = (principal: Decimal, n: number) =>
  principal.div(n).toDecimalPlaces(2, Decimal.ROUND_DOWN);

export const syntheticCoreCustomers = () =>
  Object.entries(PERSONAS).flatMap(([cif, p]) =>
    p.core ? [{ cif, fullName: p.core.fullName, label: p.label }] : [],
  );

// Production first: resolveMode throws when the mode is unset there.
export const simulatedCoreEnabled = () =>
  process.env.NODE_ENV !== 'production' && resolveMode('CORE_BANKING_MODE') === 'simulated';

export class SimulatedCoreBanking extends CoreBankingClient {
  async getCustomer(cif: string): Promise<CoreCustomer | null> {
    if (cif === 'SYN-OUTAGE') throw new CoreUnavailable();
    const core = Object.hasOwn(PERSONAS, cif) ? PERSONAS[cif].core : undefined;
    return core ? { providerMode: 'simulated', cif, ...core } : null;
  }

  async quote(
    coreProductCode: string,
    principal: Decimal,
    tenorMonths: number,
    annualRate: Decimal,
  ): Promise<Quote> {
    if (!principal.gt(0) || !Number.isInteger(tenorMonths) || tenorMonths < 1 || tenorMonths > 360)
      throw new Error('quote needs principal > 0 and an integer tenor from 1 to 360');
    if (annualRate.lt(0)) throw new Error('quote needs a rate of at least 0');
    if (coreProductCode === 'SIM-OUTAGE') throw new CoreUnavailable();
    const method = METHODS[coreProductCode];
    if (!method) throw new CoreProductNotFound(coreProductCode);

    const n = tenorMonths;
    const r = annualRate.div(1200);
    // ponytail: add-on interest is spread evenly (straight-line). Banks often split it actuarially
    // (interest = balance × monthly IRR); switch if a demo needs realistic early-payoff balances.
    const installment =
      method === 'add-on'
        ? regularAddOnPrincipal(principal, n).plus(round2(principal.times(r)))
        : r.isZero()
          ? round2(principal.div(n))
          : round2(principal.times(r).div(new Decimal(1).minus(r.plus(1).pow(-n))));

    const schedule: QuoteLine[] = [];
    let balance = principal;
    for (let period = 1; period <= n; period++) {
      const interest = round2(method === 'add-on' ? principal.times(r) : balance.times(r));
      const linePrincipal = period === n ? balance : installment.minus(interest);
      balance = balance.minus(linePrincipal);
      schedule.push({
        period,
        installment: linePrincipal.plus(interest),
        principal: linePrincipal,
        interest,
        balance,
      });
    }

    const totalInterest = schedule.reduce((sum, l) => sum.plus(l.interest), new Decimal(0));
    return {
      providerMode: 'simulated',
      installment,
      totalInterest,
      totalRepayable: principal.plus(totalInterest),
      eir: eir(principal, schedule),
      schedule,
    };
  }

  async createLoanAccount(request: LoanAccountRequest): Promise<LoanAccount> {
    if (request.settlementAccountRef === 'SYN-ACCT-OUTAGE') throw new CoreUnavailable();
    const { schedule } = await this.quote(
      request.coreProductCode,
      request.principal,
      request.tenorMonths,
      request.annualRate,
    );
    const due = dueDates(request.valueDate, schedule.length);
    return {
      providerMode: 'simulated',
      loanReference: reference('SIM-LN', request.idempotencyKey),
      schedule: schedule.map((l, i) => ({
        number: l.period,
        dueDate: due[i],
        principal: l.principal,
        interest: l.interest,
        total: l.installment,
      })),
    };
  }

  async disburse(request: DisbursementRequest): Promise<Disbursement> {
    return {
      providerMode: 'simulated',
      disbursementReference: reference('SIM-DSB', request.idempotencyKey),
    };
  }
}

/** Monthly IRR of the actual cash flows by bisection, annualised as (1 + m)^12 - 1, percent, 2 decimals. */
function eir(principal: Decimal, schedule: QuoteLine[]): Decimal {
  // Periods run 1..n, so a running discount factor replaces a power per line.
  const npv = (m: Decimal) => {
    const step = new Decimal(1).div(m.plus(1));
    let discount = step;
    let sum = principal.neg();
    for (const line of schedule) {
      sum = sum.plus(line.installment.times(discount));
      discount = discount.times(step);
    }
    return sum;
  };
  let lo = new Decimal(0);
  let hi = new Decimal(1);
  if (npv(hi).gt(0)) throw new Error('EIR is above 100% a month; the simulator does not quote it');
  while (hi.minus(lo).gt('1e-15')) {
    const mid = lo.plus(hi).div(2);
    if (npv(mid).gt(0)) lo = mid;
    else hi = mid;
  }
  return round2(lo.plus(1).pow(12).minus(1).times(100));
}
