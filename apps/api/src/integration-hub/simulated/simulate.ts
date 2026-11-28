import { setTimeout as sleep } from 'node:timers/promises';
import { ProviderUnavailable } from '../provider-unavailable';
import type { Behaviour } from './personas';

export async function simulate<R>(
  behaviour: Behaviour<R> | undefined,
  category: string,
  malformed: unknown,
): Promise<R | undefined> {
  if (behaviour?.delayMs) await sleep(behaviour.delayMs);
  switch (behaviour?.fail) {
    case 'outage':
      throw new ProviderUnavailable(category, 'outage');
    case 'timeout':
      return new Promise<never>(() => {});
    case 'malformed':
      return malformed as R;
  }
  return behaviour?.result;
}
