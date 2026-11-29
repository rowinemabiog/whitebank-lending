import { money } from '../../common/money';
import { dueDates, SimulatedCoreBanking } from './simulated-core-banking';

// Edge cases outside the spec fixtures (see the e2e suite for those).
describe('SimulatedCoreBanking', () => {
  const core = new SimulatedCoreBanking();

  it('never shows a negative balance for a tiny add-on principal', async () => {
    const { schedule } = await core.quote('SIM-PL', money('1.80'), 360, money('14.40'));
    expect(schedule.every((l) => !l.balance.isNeg() && !l.principal.isNeg())).toBe(true);
    expect(schedule[359].balance.isZero()).toBe(true);
  });

  it('refuses a rate whose EIR is beyond 100% a month instead of returning a wrong figure', async () => {
    await expect(core.quote('SIM-PL', money('1000.00'), 1, money('1500'))).rejects.toThrow(
      'EIR is above 100% a month',
    );
  });

  it('quotes 360 months in under 250 ms (was about 600 ms before the running discount factor)', async () => {
    const start = performance.now();
    await core.quote('SIM-HL', money('5000000.00'), 360, money('9.50'));
    expect(performance.now() - start).toBeLessThan(250);
  });

  it('clamps due dates to month end and rolls them past weekends and holidays', () => {
    const fromJan31 = dueDates('2026-01-31', 24);
    expect(fromJan31[0]).toBe('2026-03-02');
    expect(fromJan31[2]).toBe('2026-04-30');
    expect(fromJan31[23]).toBe('2028-01-31');
    expect(dueDates('2026-05-12', 1)).toEqual(['2026-06-15']);
    expect(dueDates('2026-11-25', 1)).toEqual(['2026-12-28']);
  });
});
