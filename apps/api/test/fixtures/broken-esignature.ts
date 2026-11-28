import {
  Envelope,
  EnvelopeRequest,
  EsignatureClient,
  EsignSigner,
  SignatureCertificate,
} from '../../src/integration-hub';

export class BrokenEsignature extends EsignatureClient {
  private documents: string[] = [];

  async createEnvelope({ documents }: EnvelopeRequest): Promise<Envelope> {
    this.documents = documents.map((d) => d.name);
    return { envelopeId: 'broken' } as Envelope;
  }

  async sign(envelopeId: string, { signerRef }: EsignSigner): Promise<SignatureCertificate> {
    return {
      envelopeId,
      signerRef,
      signedAt: new Date().toISOString(),
      documents: this.documents.map((name) => ({ name, sha256: '0'.repeat(64) })),
    } as unknown as SignatureCertificate;
  }
}
