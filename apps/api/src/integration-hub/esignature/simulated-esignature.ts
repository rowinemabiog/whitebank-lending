import { createHash, randomUUID } from 'node:crypto';
import { PERSONAS } from '../simulated/personas';
import { simulate } from '../simulated/simulate';
import {
  Envelope,
  EnvelopeNotFound,
  EnvelopeRequest,
  EsignatureClient,
  EsignSigner,
  SignatureCertificate,
  SignedDocument,
} from './esignature';

interface StoredEnvelope {
  signerRef: string;
  documents: SignedDocument[];
  certificate?: SignatureCertificate;
}

export class SimulatedEsignature extends EsignatureClient {
  // ponytail: in memory, lost on restart and never evicted; fine at demo volumes.
  private readonly envelopes = new Map<string, StoredEnvelope>();

  async createEnvelope({ documents, signer }: EnvelopeRequest): Promise<Envelope> {
    const malformed = await simulate<Omit<Envelope, 'providerMode'>>(
      PERSONAS[signer.signerRef]?.esignature,
      'esignature',
      { envelopeId: '' },
    );
    if (malformed) return { ...malformed, providerMode: 'simulated' };
    const envelopeId = randomUUID();
    this.envelopes.set(envelopeId, {
      signerRef: signer.signerRef,
      documents: documents.map(({ name, content }) => ({
        name,
        sha256: createHash('sha256').update(content).digest('hex'),
      })),
    });
    return { envelopeId, providerMode: 'simulated' };
  }

  async sign(envelopeId: string, { signerRef }: EsignSigner): Promise<SignatureCertificate> {
    const malformed = await simulate<Omit<SignatureCertificate, 'providerMode'>>(
      PERSONAS[signerRef]?.esignature,
      'esignature',
      { envelopeId, signerRef, signedAt: new Date().toISOString(), documents: [] },
    );
    if (malformed) return { ...malformed, providerMode: 'simulated' };
    const envelope = this.envelopes.get(envelopeId);
    if (envelope?.signerRef !== signerRef) throw new EnvelopeNotFound(envelopeId, signerRef);
    envelope.certificate ??= {
      envelopeId,
      signerRef,
      signedAt: new Date().toISOString(),
      documents: envelope.documents,
      providerMode: 'simulated',
    };
    return structuredClone(envelope.certificate);
  }
}
