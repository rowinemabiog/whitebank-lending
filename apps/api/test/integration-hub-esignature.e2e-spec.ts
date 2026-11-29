import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import {
  EnvelopeNotFound,
  EnvelopeRequest,
  EsignatureClient,
  ProviderUnavailable,
  runEsignatureConformance,
} from '../src/integration-hub';
import { BrokenEsignature } from './fixtures/broken-esignature';

type Env = Record<string, string | undefined>;

const DOCUMENTS: EnvelopeRequest['documents'] = [
  { name: 'disclosure-statement.pdf', content: Buffer.from('Disclosure statement (synthetic)') },
  { name: 'loan-agreement.pdf', content: Buffer.from('Loan agreement (synthetic)') },
];
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const signer = (signerRef: string) => ({ signerRef });

describe('integration-hub-esignature', () => {
  const OTHER_MODES = [
    'CORE_BANKING_MODE',
    'CREDIT_BUREAU_MODE',
    'KYC_MODE',
    'AML_MODE',
    'FRAUD_MODE',
    'INCOME_VERIFICATION_MODE',
    'STATEMENT_ANALYSIS_MODE',
  ];
  const VARS = ['ESIGNATURE_MODE', 'ESIGNATURE_TIMEOUT_MS', 'NODE_ENV', ...OTHER_MODES];
  const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  let app: INestApplication | undefined;

  const setEnv = (vars: Env) => {
    for (const [k, v] of Object.entries({ NODE_ENV: 'test', ...vars }))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  };

  const SIMULATED: Env = { ESIGNATURE_MODE: 'simulated', ESIGNATURE_TIMEOUT_MS: undefined };

  const boot = async (vars: Env = {}) => {
    setEnv({ ...SIMULATED, ...vars });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await configureApp(moduleRef.createNestApplication()).init();
    return app.get(EsignatureClient);
  };

  const failures = (client: EsignatureClient, signerRef: string) =>
    Promise.all(
      [
        () => client.createEnvelope({ documents: DOCUMENTS, signer: signer(signerRef) }),
        () => client.sign(randomUUID(), signer(signerRef)),
      ].map(async (call) => {
        const start = performance.now();
        const error = await call().catch((e: unknown) => e);
        const ms = performance.now() - start;
        return {
          error: error instanceof ProviderUnavailable && [error.category, error.reason],
          ms,
        };
      }),
    );

  // A boot that fails leaves the DataSource TypeORM already opened; close it so Jest can exit.
  const startupError = async (vars: Env) => {
    setEnv({ ...SIMULATED, ...vars });
    const opened: Promise<DataSource>[] = [];
    const initialize = DataSource.prototype.initialize;
    const spy = jest.spyOn(DataSource.prototype, 'initialize').mockImplementation(function (
      this: DataSource,
    ) {
      const ready = initialize.call(this);
      opened.push(ready);
      return ready;
    });
    try {
      await Test.createTestingModule({ imports: [AppModule] }).compile();
      return 'started';
    } catch (e) {
      return (e as Error).message;
    } finally {
      spy.mockRestore();
      await Promise.all(opened.map((ready) => ready.then((ds) => ds.destroy()).catch(() => {})));
    }
  };

  afterEach(async () => {
    await app?.close();
    app = undefined;
    setEnv(saved);
  });

  it('Signing returns a certificate covering every document hash, labelled simulated', async () => {
    const client = await boot({ ESIGNATURE_MODE: undefined });
    const envelope = await client.createEnvelope({
      documents: DOCUMENTS,
      signer: signer('SYN-F1-PRIME'),
    });
    expect(envelope).toEqual({
      envelopeId: expect.stringMatching(/\S/),
      providerMode: 'simulated',
    });
    const certificate = await client.sign(envelope.envelopeId, signer('SYN-F1-PRIME'));
    expect(certificate).toEqual({
      envelopeId: envelope.envelopeId,
      signerRef: 'SYN-F1-PRIME',
      signedAt: expect.any(String),
      documents: DOCUMENTS.map((d) => ({ name: d.name, sha256: sha256(d.content) })),
      providerMode: 'simulated',
    });
    expect(Number.isNaN(Date.parse(certificate.signedAt))).toBe(false);
  });

  it('Signing twice returns the same certificate', async () => {
    const client = await boot();
    const { envelopeId } = await client.createEnvelope({
      documents: DOCUMENTS,
      signer: signer('SYN-F1-PRIME'),
    });
    const first = await client.sign(envelopeId, signer('SYN-F1-PRIME'));
    expect(await client.sign(envelopeId, signer('SYN-F1-PRIME'))).toEqual(first);
  });

  it('Unknown envelope is refused', async () => {
    const client = await boot();
    const error = await client.sign(randomUUID(), signer('SYN-F1-PRIME')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EnvelopeNotFound);
    expect(error).not.toBeInstanceOf(ProviderUnavailable);
  });

  it('Signer not on the envelope is refused', async () => {
    const client = await boot();
    const { envelopeId } = await client.createEnvelope({
      documents: DOCUMENTS,
      signer: signer('SYN-F1-PRIME'),
    });
    await expect(client.sign(envelopeId, signer('SYN-NOBODY'))).rejects.toBeInstanceOf(
      EnvelopeNotFound,
    );
    expect((await client.sign(envelopeId, signer('SYN-F1-PRIME'))).signerRef).toBe('SYN-F1-PRIME');
  });

  it('Outage persona returns provider unavailable for e-signature', async () => {
    const client = await boot({ ESIGNATURE_TIMEOUT_MS: '200' });
    for (const { error, ms } of await failures(client, 'SYN-OUTAGE')) {
      expect(error).toEqual(['esignature', 'outage']);
      expect(ms).toBeLessThan(200);
    }
  });

  it('Malformed e-signature reply returns provider unavailable without a crash', async () => {
    const client = await boot();
    expect((await failures(client, 'SYN-MALFORMED')).map((r) => r.error)).toEqual([
      ['esignature', 'malformed'],
      ['esignature', 'malformed'],
    ]);
    const { envelopeId } = await client.createEnvelope({
      documents: DOCUMENTS,
      signer: signer('SYN-F1-PRIME'),
    });
    expect((await client.sign(envelopeId, signer('SYN-F1-PRIME'))).providerMode).toBe('simulated');
  });

  it('Unanswered e-signature request times out as provider unavailable', async () => {
    const client = await boot({ ESIGNATURE_TIMEOUT_MS: '200' });
    for (const { error, ms } of await failures(client, 'SYN-TIMEOUT')) {
      expect(error).toEqual(['esignature', 'timeout']);
      expect(ms).toBeGreaterThanOrEqual(190);
      expect(ms).toBeLessThan(1000);
    }
  });

  it('Invalid e-signature timeout is refused', async () => {
    expect(await startupError({ ESIGNATURE_TIMEOUT_MS: 'soon' })).toContain(
      'ESIGNATURE_TIMEOUT_MS must be a positive whole number of milliseconds',
    );
  });

  it('Live e-signature mode is refused outside production', async () => {
    expect(await startupError({ ESIGNATURE_MODE: 'live' })).toContain(
      'ESIGNATURE_MODE: live mode is not allowed outside production',
    );
  });

  it('Production requires the e-signature provider mode', async () => {
    expect(
      await startupError({
        NODE_ENV: 'production',
        ...Object.fromEntries(OTHER_MODES.map((v) => [v, 'simulated'])),
        ESIGNATURE_MODE: undefined,
      }),
    ).toContain('ESIGNATURE_MODE must be set in production');
  });

  it('Unknown e-signature provider mode is refused', async () => {
    expect(await startupError({ ESIGNATURE_MODE: 'mock' })).toContain(
      'ESIGNATURE_MODE must be one of simulated, sandbox, live',
    );
  });

  it('E-signature mode without a provider is refused', async () => {
    expect(await startupError({ ESIGNATURE_MODE: 'sandbox' })).toContain(
      'no sandbox e-signature provider yet',
    );
  });

  it('E-signature conformance suite passes the simulator and fails a broken provider', async () => {
    const client = await boot();
    const subjects = { signer: 'SYN-F1-PRIME' };
    expect(await runEsignatureConformance(client, subjects, 'simulated')).toEqual([]);
    expect(await runEsignatureConformance(new BrokenEsignature(), subjects, 'simulated')).toEqual(
      expect.arrayContaining([
        expect.stringContaining('providerMode'),
        expect.stringContaining('sha256 does not match'),
        expect.stringContaining('unknown envelope'),
        expect.stringContaining('signer not on the envelope'),
      ]),
    );
  });
});
