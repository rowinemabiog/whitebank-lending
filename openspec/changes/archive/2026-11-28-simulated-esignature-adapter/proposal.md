# Proposal

## Why

In F1 step 04 the borrower reviews the disclosure, accepts and e-signs, so lending needs an e-signature provider behind a standard contract. Today integration-hub has core banking, bureau, KYC, AML and fraud, but no e-signature. This change, issue #14, adds the e-signature category on the adapter pattern from #9. It delivers the borrower-signing and audit-certificate part of `LND-DOC-005`, plus `LND-IH-007` and `LND-IH-009` for e-signature (with the provider-mode rules of `LND-IH-008` and the timeout part of `LND-IH-003` that every category follows).

## What Changes

- **Contract.** `EsignatureClient` has two methods:
  - `createEnvelope({ documents, signer })` takes one or more `{ name, content }` documents (content is the bytes) and a `{ signerRef }`, and returns `{ envelopeId, providerMode }`;
  - `sign(envelopeId, signer)` simulates the borrower signing and returns a certificate `{ envelopeId, signerRef, signedAt, documents: { name, sha256 }[], providerMode }`.

  Signing an envelope twice returns the same certificate. An unknown envelope, or a signer not on the envelope, throws a new `EnvelopeNotFound`.

- **Personas.** `simulated/personas.ts` gains an `esignature` block with delay and failure only:
  - `SYN-F1-PRIME` signs after a short delay;
  - `SYN-OUTAGE`, `SYN-TIMEOUT` and `SYN-MALFORMED` fail both calls as in every other category.

  Any other signer ref signs normally.

- **Simulator, guard and provider array** as `docs/integration-hub.md` prescribes, with env vars `ESIGNATURE_MODE` and `ESIGNATURE_TIMEOUT_MS` (default 5000). Failures become `ProviderUnavailable('esignature', reason)`; `EnvelopeNotFound` passes through the guard unchanged.
- **Conformance suite** `runEsignatureConformance(client, { signer }, expectedMode)`. It creates an envelope, signs it, checks that the certificate covers every document by SHA-256, and checks that an unknown envelope is refused.
- **Docs.** `docs/integration-hub.md` lists `esignature/`; `apps/api/.env.example` gets the two variables.

## Capabilities

### New Capabilities

- `integration-hub-esignature`: borrower e-signature for the rest of lending, through one contract any e-signature provider can serve. It covers envelope creation, signing with an audit certificate of the document hashes, the simulated provider and its personas, provider-unavailable handling, the provider-mode rules and a conformance suite.

### Modified Capabilities

None. The other integration-hub capabilities keep their requirements.

## Impact

- **Nest modules:** only `integration-hub`. It gains an `esignature/` folder, one provider spread (after the screening ones) and one export in `integration-hub.module.ts`, and new public names in `index.ts` (ADR-0001 R2). #26 touches the same module, index and persona files in parallel; each adds its own lines.
- **API contract:** no route changes; `openapi.json` is unchanged.
- **Database:** none. The simulator keeps envelopes in memory, so ADR-0002 R1 does not apply and no tenant-isolation Scenario is needed.
- **Config:** two new env vars; `ESIGNATURE_MODE` is required in production. The `platform-channel-access` production-boot test must set it.
- **Dependencies:** none. SHA-256 and UUIDs come from `node:crypto`.

## Out of scope

- Bank signatory signing, signing order, declining to sign.
- Vendor sandboxes (DocuSign, Adobe Acrobat Sign, Dropbox Sign), provider callbacks and webhooks.
- Storing envelopes or certificates against the case, and showing them in the case repository: the issue that wires signing into F1 does that.
- Document generation (`LND-DOC-004`) and the document repository (`LND-DOC-006`).
- Signer identity fields (name, email, mobile) in the request.
- Retries, circuit breakers, call log, caching, costs (as in #9).
