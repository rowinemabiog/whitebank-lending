import { PERSONAS } from '../simulated/personas';
import { simulate } from '../simulated/simulate';
import { AmlClient, AmlInquiry, AmlResult } from './aml';

export class SimulatedAml extends AmlClient {
  async screen({ subjectRef }: AmlInquiry): Promise<AmlResult> {
    const result = await simulate(PERSONAS[subjectRef]?.aml, 'aml', {
      outcome: 'match',
      matches: [],
    });
    return { ...(result ?? { outcome: 'clear' }), providerMode: 'simulated' };
  }
}
