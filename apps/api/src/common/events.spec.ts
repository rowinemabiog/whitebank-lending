import { EventBus } from './events';

describe('EventBus', () => {
  it('delivers nothing after shutdown', async () => {
    const bus = new EventBus();
    const handler = jest.fn();
    bus.on('AgreementSigned', 'test', handler);
    bus.onModuleDestroy();
    bus.publish('AgreementSigned', 'tenant', { applicationId: 'a', agreementId: 'g' });
    await new Promise((r) => setImmediate(r));
    expect(handler).not.toHaveBeenCalled();
  });
});
