import { createHash, randomUUID } from 'node:crypto';
import type { ProviderMode } from '../provider-mode';
import {
  EnvelopeNotFound,
  EnvelopeRequest,
  EsignatureClient,
  reportCertificateProblems,
  reportEnvelopeProblems,
} from './esignature';

export interface EsignatureSubjects {
  signer: string;
}

const DOCUMENTS: EnvelopeRequest['documents'] = [
  { name: 'conformance-a.txt', content: Buffer.from('Conformance document A (synthetic)') },
  { name: 'conformance-b.txt', content: Buffer.from('Conformance document B (synthetic)') },
];

/**
 * The e-signature conformance suite (LND-IH-009): every way `client` breaks the envelope and
 * certificate contract, the mode label, the document hashes or the unknown-envelope refusal. Empty
 * means it conforms. Every provider must pass it before it is enabled.
 */
export async function runEsignatureConformance(
  client: EsignatureClient,
  { signer: signerRef }: EsignatureSubjects,
  expectedMode: ProviderMode,
): Promise<string[]> {
  const failures: string[] = [];
  const signer = { signerRef };
  const checkMode = (what: string, mode: unknown) => {
    if (mode !== undefined && mode !== expectedMode)
      failures.push(`${what}: labelled ${String(mode)}, expected ${expectedMode}`);
  };

  let envelope;
  try {
    envelope = await client.createEnvelope({ documents: DOCUMENTS, signer });
  } catch (e) {
    return [`envelope: createEnvelope failed (${(e as Error).message})`];
  }
  failures.push(...reportEnvelopeProblems(envelope).map((p) => `envelope: ${p}`));
  checkMode('envelope', envelope?.providerMode);

  try {
    const certificate = await client.sign(envelope?.envelopeId, signer);
    failures.push(
      ...reportCertificateProblems(certificate, envelope?.envelopeId, signerRef).map(
        (p) => `certificate: ${p}`,
      ),
    );
    checkMode('certificate', certificate?.providerMode);
    const signed = Array.isArray(certificate?.documents) ? certificate.documents : [];
    const expected = DOCUMENTS.map((d) => ({
      name: d.name,
      sha256: createHash('sha256').update(d.content).digest('hex'),
    }));
    for (const d of expected)
      if (!signed.some((s) => s?.name === d.name && s?.sha256 === d.sha256))
        failures.push(`certificate: ${d.name} is missing or its sha256 does not match the content`);
    if (signed.length !== expected.length)
      failures.push(`certificate: lists ${signed.length} documents, expected ${expected.length}`);
  } catch (e) {
    failures.push(`certificate: sign failed (${(e as Error).message})`);
  }

  const expectNotFound = async (what: string, envelopeId: string, ref: string) => {
    const error = await client.sign(envelopeId, { signerRef: ref }).catch((e: unknown) => e);
    if (!(error instanceof EnvelopeNotFound)) failures.push(`${what}: not refused as not found`);
  };
  await expectNotFound('unknown envelope', randomUUID(), signerRef);
  await expectNotFound('signer not on the envelope', envelope?.envelopeId, `${signerRef}-OTHER`);
  return failures;
}
