# Design

## Context

#9 built the adapter pattern on the credit bureau and wrote the recipe in `docs/integration-hub.md`. #12 applied it to KYC, AML and fraud and added the shared `simulated/simulate.ts`. This change applies the recipe once more, for e-signature. Requirements are in `specs/integration-hub-esignature/spec.md`.

E-signature differs from the earlier categories in two ways:

- It has two calls with state between them: create an envelope, then sign it.
- It has a caller error that is not an outage: an unknown envelope.

Every decision below was settled in the #14 grill.

## Goals / Non-Goals

**Goals:**

- An `EsignatureClient` that the issue wiring F1 step 04 can inject without knowing the provider.
- No change to the shared plumbing (`provider-mode.ts`, `provider-unavailable.ts`, `simulate.ts`) or to the other integration-hub capabilities.

**Non-Goals:**

- Storing certificates against the case, bank signatories, vendor sandboxes, callbacks (proposal, Out of scope).

## Decisions

### Files

Under `apps/api/src/integration-hub/esignature/`:

- `esignature.ts`
- `simulated-esignature.ts`
- `guarded-esignature.ts`
- `esignature.providers.ts`
- `esignature.conformance.ts`

Also:

| File                                                | Change                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| `simulated/personas.ts`                             | `esignature?: Behaviour<never>` on `Persona`; blocks on four personas |
| `integration-hub.module.ts`                         | `...esignatureProviders` after `...fraudProviders`; export the client |
| `index.ts`                                          | client, types, `EnvelopeNotFound`, conformance function and subjects  |
| `apps/api/.env.example`                             | `ESIGNATURE_MODE=simulated`, `ESIGNATURE_TIMEOUT_MS=5000`             |
| `apps/api/test/platform-channel-access.e2e-spec.ts` | its production boot also sets `ESIGNATURE_MODE: 'simulated'`          |

New tests: `apps/api/test/integration-hub-esignature.e2e-spec.ts` and `apps/api/test/fixtures/broken-esignature.ts`.

### Names

The category is `esignature` in `ProviderUnavailable`, with env vars `ESIGNATURE_MODE` and `ESIGNATURE_TIMEOUT_MS` (default 5000). The no-provider message is `ESIGNATURE_MODE: no <mode> e-signature provider yet`.

### Contract

```ts
interface EsignDocument {
  name: string; // e.g. disclosure-statement.pdf
  content: Buffer;
}
interface EsignSigner {
  signerRef: string; // synthetic SYN-… ref until intake brings identity fields
}
interface EnvelopeRequest {
  documents: [EsignDocument, ...EsignDocument[]]; // non-empty, enforced by the compiler
  signer: EsignSigner;
}
interface Envelope {
  envelopeId: string;
  providerMode: ProviderMode;
}
interface SignatureCertificate {
  envelopeId: string;
  signerRef: string;
  signedAt: string; // ISO 8601 UTC
  documents: { name: string; sha256: string }[]; // sha256: 64 lowercase hex chars of the content
  providerMode: ProviderMode;
}

abstract class EsignatureClient {
  abstract createEnvelope(request: EnvelopeRequest): Promise<Envelope>;
  abstract sign(envelopeId: string, signer: EsignSigner): Promise<SignatureCertificate>;
}

class EnvelopeNotFound extends UnprocessableEntityException {
  constructor(envelopeId: string, signerRef: string) {
    super(`No envelope ${envelopeId} for signer ${signerRef}`);
  }
}
```

The provider hashes the bytes it received, so the certificate proves what was signed. `EnvelopeNotFound` covers both an unknown envelope and a signer who is not on it, and follows `CoreProductNotFound` (422).

### Contract checks

`esignature.ts` exports two functions:

- `reportEnvelopeProblems(value): string[]`: the result is an object, `providerMode` is one of the three modes, and `envelopeId` is a non-empty string.
- `reportCertificateProblems(value, envelopeId, signerRef): string[]`:
  - `providerMode` is one of the three modes;
  - `envelopeId` and `signerRef` equal the request's values;
  - `signedAt` is a string that `Date.parse` accepts;
  - `documents` is a non-empty array, each entry with a non-empty string `name` and a `sha256` matching `/^[0-9a-f]{64}$/`.

Both are stateless. Matching the hashes to the submitted documents needs both calls, so only the conformance suite checks that.

### Personas

`Persona` gains `esignature?: Behaviour<never>`. It carries delay and failure only: signing has no outcome besides success, and declining to sign is out of scope.

| Ref             | esignature          |
| --------------- | ------------------- |
| `SYN-F1-PRIME`  | `delayMs: 100`      |
| `SYN-OUTAGE`    | `fail: 'outage'`    |
| `SYN-TIMEOUT`   | `fail: 'timeout'`   |
| `SYN-MALFORMED` | `fail: 'malformed'` |

The block is keyed by `signerRef` and applies to both calls. Any other ref signs normally.

### Simulator

`SimulatedEsignature` keeps envelopes in memory on its instance, which is a singleton in the module:

```ts
private readonly envelopes = new Map<
  string,
  { signerRef: string; documents: { name: string; sha256: string }[]; certificate?: SignatureCertificate }
>();
```

- **`createEnvelope`.** It first runs `simulate(PERSONAS[signerRef]?.esignature, 'esignature', { envelopeId: '' })`. A malformed payload comes back labelled `simulated` and is returned as is. Otherwise it hashes each document with `createHash('sha256')` and stores the envelope under `randomUUID()`, both from `node:crypto`. It returns `{ envelopeId, providerMode: 'simulated' }`.
- **`sign`.** It first runs `simulate()` for the signer, with a malformed payload of `{ envelopeId, signerRef, signedAt: <now>, documents: [] }`. Then:
  - an unknown id, or a `signerRef` that is not the envelope's, throws `EnvelopeNotFound`;
  - an envelope that is already signed returns its stored certificate;
  - otherwise it builds the certificate with `signedAt: new Date().toISOString()` and stores it. It returns a `structuredClone`, so a caller cannot change the stored certificate.

### Guard

`GuardedEsignature` copies `GuardedKyc` for both methods: it calls `withTimeout(…, ms, 'esignature')`, then throws `ProviderUnavailable('esignature', 'malformed')` when the method's report has any problems.

`withTimeout` turns every error that is not a `ProviderUnavailable` into `outage`, so `sign` has to let `EnvelopeNotFound` through inside the thunk:

```ts
const result = await withTimeout(
  () =>
    this.inner
      .sign(id, signer)
      .catch((e) => (e instanceof EnvelopeNotFound ? e : Promise.reject(e))),
  this.ms,
  'esignature',
);
if (result instanceof EnvelopeNotFound) throw result;
```

### Provider array

`esignatureProviders` copies `kycProviders`, using `resolveMode('ESIGNATURE_MODE')` and `timeoutMs('ESIGNATURE_TIMEOUT_MS')`. The spread goes after `...fraudProviders`, so the existing "Production requires …" tests still fail on their own category first.

### Conformance suite

```ts
interface EsignatureSubjects {
  /** A signer the provider can create and sign envelopes for. */
  signer: string;
}
runEsignatureConformance(client, subjects, expectedMode): Promise<string[]>
```

1. Create an envelope with two fixed synthetic documents, `conformance-a.txt` and `conformance-b.txt`, with short synthetic text contents. A throw is a failure, and the suite stops.
2. Prefix each `reportEnvelopeProblems` message with `envelope:`, and check the mode label.
3. Sign it. A throw is a failure, and the suite skips to step 5.
4. Prefix each `reportCertificateProblems` message with `certificate:`, and check the mode label. Then check that `documents` holds exactly the two names, each with the SHA-256 of its content. Order does not matter.
5. Sign `randomUUID()` as the signer. Anything other than a rejection with `EnvelopeNotFound` is the failure `unknown envelope: not refused as not found`. Then sign the step 1 envelope as `<signer>-OTHER`; anything but `EnvelopeNotFound` is `signer not on the envelope: not refused as not found`.

The suite never uses failure personas.

### Broken fixture

`BrokenEsignature` breaks the contract in three ways:

- `createEnvelope` returns `{ envelopeId: 'broken' }`, with no `providerMode`;
- `sign` returns a certificate that echoes the request, has no `providerMode`, and gives each document `sha256: '0'.repeat(64)`;
- `sign` never throws, so an unknown envelope or a signer not on it is accepted.

The suite reports failures naming `providerMode`, `sha256` and the unknown envelope.

### Scenario tests

The tests follow `integration-hub-screening-checks.e2e-spec.ts`. They boot `AppModule` and call `app.get(EsignatureClient)`, with `ESIGNATURE_MODE`, `ESIGNATURE_TIMEOUT_MS`, `NODE_ENV` and the other mode vars saved and restored. The documents are synthetic `Buffer.from('…(synthetic)')` contents. The expected hashes are computed in the test with `node:crypto`.

"Production requires the e-signature provider mode" sets the core-banking, bureau, KYC, AML and fraud modes, and leaves `ESIGNATURE_MODE` unset.

## Rejected

- **Caller-supplied hashes (`{ name, sha256 }` in):** the certificate would only echo what the caller claimed. A real provider hashes what it received.
- **Document repository refs as input:** `LND-DOC-006` does not exist yet.
- **Runtime check for an empty document list:** the non-empty tuple type rejects it at compile time with no code.
- **Signer name, email and mobile:** no intake identity fields yet; `signerRef` matches the screening inquiries.
- **Persisting envelopes in a table:** the simulator needs no durability. Storing certificates against the case belongs to the issue wiring F1.
- **Deterministic envelope ids and `signedAt`:** a real clock and random ids behave like a provider. The persona-driven behaviour stays deterministic.
- **Separate `SignerNotOnEnvelope` error:** nothing needs to tell it apart from an unknown envelope yet.
- **Error on a second `sign`:** returning the stored certificate makes a retry after a timeout safe.
- **A stateful guard that checks hashes:** the guard stays stateless like the others. The conformance suite proves hash coverage.
- **Separate persona blocks for create and sign:** nothing needs a persona that creates fine and then fails to sign.
- **Treating 4xx `HttpException`s as pass-through in `withTimeout`:** a change to shared plumbing for one category. The guard-local catch keeps the blast radius to e-signature.
- **Checking "sign twice returns the same certificate" in the conformance suite:** it was not agreed as a contract every vendor must meet; the Scenario covers the simulator.

## Risks / Trade-offs

- [Envelopes vanish on restart] → Acceptable for a simulator. Every result is labelled `simulated`, and the F1 wiring issue stores certificates.
- [The envelope map grows without bound in a long-running dev server] → A few hundred bytes per envelope at demo volumes. ponytail: clear on restart; add eviction if a soak test ever needs it.
- [#26 edits `integration-hub.module.ts`, `index.ts`, `personas.ts` and the `platform-channel-access` production boot in parallel] → Each adds separate lines, and the rebase keeps both sides (ship-issue pre-merge sync).

## Migration Plan

There is no database migration. Production must set `ESIGNATURE_MODE` before it upgrades, or the API will not start. `ESIGNATURE_TIMEOUT_MS` is optional. Rollback is reverting the commit.
