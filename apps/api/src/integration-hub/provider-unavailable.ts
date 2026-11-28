import { ServiceUnavailableException } from '@nestjs/common';

export type UnavailableReason = 'timeout' | 'outage' | 'malformed';

/** Any provider that timed out, failed or replied off-contract (LND-IH-003). Callers fall back on it. */
export class ProviderUnavailable extends ServiceUnavailableException {
  constructor(
    readonly category: string,
    readonly reason: UnavailableReason,
  ) {
    super(`${category} provider is unavailable (${reason})`);
  }
}

export async function withTimeout<T>(
  work: () => Promise<T>,
  ms: number,
  category: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ProviderUnavailable(category, 'timeout')), ms);
  });
  try {
    // A thunk, so a provider that throws before returning its promise is caught too.
    return await Promise.race([Promise.resolve().then(work), timeout]);
  } catch (e) {
    throw e instanceof ProviderUnavailable ? e : new ProviderUnavailable(category, 'outage');
  } finally {
    clearTimeout(timer);
  }
}
