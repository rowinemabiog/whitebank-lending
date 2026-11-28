import { UnprocessableEntityException } from '@nestjs/common';
import type { ProviderMode } from '../provider-mode';

export interface EsignDocument {
  name: string;
  content: Buffer;
}

export interface EsignSigner {
  /** Synthetic signer reference (`SYN-…`) until intake brings identity fields. */
  signerRef: string;
}

export interface EnvelopeRequest {
  documents: [EsignDocument, ...EsignDocument[]];
  signer: EsignSigner;
}

export interface Envelope {
  envelopeId: string;
  providerMode: ProviderMode;
}

export interface SignedDocument {
  name: string;
  /** SHA-256 of the content the provider received, 64 lowercase hex characters. */
  sha256: string;
}

export interface SignatureCertificate {
  envelopeId: string;
  signerRef: string;
  /** ISO 8601, UTC. */
  signedAt: string;
  documents: SignedDocument[];
  providerMode: ProviderMode;
}

/** An e-signature provider as lending sees it (LND-IH-001). Inject this class; the module picks the provider. */
export abstract class EsignatureClient {
  abstract createEnvelope(request: EnvelopeRequest): Promise<Envelope>;
  abstract sign(envelopeId: string, signer: EsignSigner): Promise<SignatureCertificate>;
}

/** No envelope with this id for this signer: a caller error, never `ProviderUnavailable`. */
export class EnvelopeNotFound extends UnprocessableEntityException {
  constructor(envelopeId: string, signerRef: string) {
    super(`No envelope ${envelopeId} for signer ${signerRef}`);
  }
}

const MODES = ['simulated', 'sandbox', 'live'];
const isNonEmptyString = (x: unknown) => typeof x === 'string' && x.length > 0;

export function reportEnvelopeProblems(value: unknown): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['result is not an object'];
  const problems: string[] = [];
  if (!MODES.includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (!isNonEmptyString(r.envelopeId)) problems.push('envelopeId is not a non-empty string');
  return problems;
}

export function reportCertificateProblems(
  value: unknown,
  envelopeId: string,
  signerRef: string,
): string[] {
  const r = value as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null) return ['result is not an object'];
  const problems: string[] = [];
  if (!MODES.includes(r.providerMode as string))
    problems.push('providerMode is missing or unknown');
  if (r.envelopeId !== envelopeId) problems.push('envelopeId does not match the request');
  if (r.signerRef !== signerRef) problems.push('signerRef does not match the request');
  if (typeof r.signedAt !== 'string' || Number.isNaN(Date.parse(r.signedAt)))
    problems.push('signedAt is not a timestamp');
  if (!Array.isArray(r.documents) || r.documents.length === 0)
    return [...problems, 'documents is not a non-empty list'];
  for (const d of r.documents as Record<string, unknown>[]) {
    if (!isNonEmptyString(d?.name)) problems.push('a document has no name');
    if (typeof d?.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(d.sha256))
      problems.push(`document ${String(d?.name)}: sha256 is not 64 lowercase hex characters`);
  }
  return problems;
}
