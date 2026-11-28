import { ProviderUnavailable, withTimeout } from './provider-unavailable';

describe('withTimeout', () => {
  const reason = (work: () => Promise<unknown>) =>
    withTimeout(work, 50, 'credit-bureau').catch((e: ProviderUnavailable) => e.reason);

  it('turns a rejected provider call into an outage', async () => {
    expect(await reason(() => Promise.reject(new Error('ECONNREFUSED')))).toBe('outage');
  });

  it('turns a provider that throws before returning a promise into an outage', async () => {
    expect(
      await reason(() => {
        throw new Error('bad config');
      }),
    ).toBe('outage');
  });
});
