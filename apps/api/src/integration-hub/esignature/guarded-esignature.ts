import { ProviderUnavailable, withTimeout } from '../provider-unavailable';
import {
  Envelope,
  EnvelopeNotFound,
  EnvelopeRequest,
  EsignatureClient,
  EsignSigner,
  reportCertificateProblems,
  reportEnvelopeProblems,
  SignatureCertificate,
} from './esignature';

const resolveNotFoundPastTimeoutGuard = (e: unknown) =>
  e instanceof EnvelopeNotFound ? e : Promise.reject(e);

export class GuardedEsignature extends EsignatureClient {
  constructor(
    private readonly inner: EsignatureClient,
    private readonly ms: number,
  ) {
    super();
  }

  async createEnvelope(request: EnvelopeRequest): Promise<Envelope> {
    const result = await withTimeout(
      () => this.inner.createEnvelope(request),
      this.ms,
      'esignature',
    );
    if (reportEnvelopeProblems(result).length)
      throw new ProviderUnavailable('esignature', 'malformed');
    return result;
  }

  async sign(envelopeId: string, signer: EsignSigner): Promise<SignatureCertificate> {
    const result = await withTimeout(
      () =>
        Promise.resolve()
          .then(() => this.inner.sign(envelopeId, signer))
          .catch(resolveNotFoundPastTimeoutGuard),
      this.ms,
      'esignature',
    );
    if (result instanceof EnvelopeNotFound) throw result;
    if (reportCertificateProblems(result, envelopeId, signer.signerRef).length)
      throw new ProviderUnavailable('esignature', 'malformed');
    return result;
  }
}
