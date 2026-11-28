# Tasks

## 1. Contract and personas

- [x] 1.1 Create `integration-hub/esignature/esignature.ts` with `EsignatureClient`, the `EsignDocument`, `EsignSigner`, `EnvelopeRequest`, `Envelope` and `SignatureCertificate` types, `EnvelopeNotFound`, `reportEnvelopeProblems` and `reportCertificateProblems`, per design.md "Contract" and "Contract checks". Verify: typecheck passes.
- [x] 1.2 In `simulated/personas.ts`, add `esignature?: Behaviour<never>` to `Persona` and fill the blocks per the design.md persona table. Verify: typecheck passes, and the screening-checks e2e suite passes unchanged.

## 2. Simulator, guard and wiring

- [x] 2.1 Create `simulated-esignature.ts` per design.md "Simulator". Verify: typecheck passes.
- [x] 2.2 Create `guarded-esignature.ts` and `esignature.providers.ts` per design.md "Guard" and "Provider array". Verify: typecheck passes.
- [x] 2.3 Add `...esignatureProviders` after `...fraudProviders` and `EsignatureClient` to the exports in `integration-hub.module.ts`. Add to `index.ts`: the client, the types, `EnvelopeNotFound`, `runEsignatureConformance` and `EsignatureSubjects`. Add `ESIGNATURE_MODE` and `ESIGNATURE_TIMEOUT_MS`, each with a one-line comment, to `apps/api/.env.example`. In `apps/api/test/platform-channel-access.e2e-spec.ts`, set `ESIGNATURE_MODE: 'simulated'` in the production boot and add it to that test's env restore. Verify: typecheck passes; the credit-bureau, core-banking, screening-checks and platform-channel-access e2e suites pass; and the `openapi.json is up to date` test passes with no diff.

## 3. Conformance suite

- [x] 3.1 Create `esignature.conformance.ts` per design.md "Conformance suite". Verify: typecheck passes.
- [x] 3.2 Create `apps/api/test/fixtures/broken-esignature.ts` with `BrokenEsignature` per design.md "Broken fixture". Verify: typecheck passes.

## 4. Scenarios (`apps/api/test/integration-hub-esignature.e2e-spec.ts`)

Boot `AppModule` and use `app.get(EsignatureClient)`, as the screening-checks suite does. Before each test, set `ESIGNATURE_MODE`, `ESIGNATURE_TIMEOUT_MS`, the other five mode vars and `NODE_ENV`; restore them in `afterEach`. The documents are synthetic `Buffer` contents, and the expected hashes come from `node:crypto` in the test.

- [x] 4.1 Add the e2e test `Signing returns a certificate covering every document hash, labelled simulated`. With `ESIGNATURE_MODE` unset and `NODE_ENV=test`, create an envelope for `SYN-F1-PRIME` with `disclosure-statement.pdf` and `loan-agreement.pdf`, then sign it as `SYN-F1-PRIME`. Both results are `simulated`. The certificate echoes the envelope id and signer, has a `signedAt` that parses, and lists both names with their SHA-256. Verify: it passes.
- [x] 4.2 Add the e2e test `Signing twice returns the same certificate`: a second `sign` deep-equals the first certificate. Verify: it passes.
- [x] 4.3 Add the e2e test `Unknown envelope is refused`: `sign(randomUUID(), { signerRef: 'SYN-F1-PRIME' })` rejects with `EnvelopeNotFound` and not `ProviderUnavailable`. Verify: it passes.
- [x] 4.4 Add the e2e test `Signer not on the envelope is refused`: signing a `SYN-F1-PRIME` envelope as `SYN-NOBODY` rejects with `EnvelopeNotFound`, then signing it as `SYN-F1-PRIME` succeeds. Verify: it passes.
- [x] 4.5 Add the e2e test `Outage persona returns provider unavailable for e-signature`: with the timeout at 200, `createEnvelope` for `SYN-OUTAGE` and `sign(randomUUID(), SYN-OUTAGE)` each reject in under 200 ms with `ProviderUnavailable` `['esignature', 'outage']`. Verify: it passes.
- [x] 4.6 Add the e2e test `Malformed e-signature reply returns provider unavailable without a crash`: `createEnvelope` and `sign` for `SYN-MALFORMED` each reject with `['esignature', 'malformed']`, then a `SYN-F1-PRIME` envelope is created and signed on the same app. Verify: it passes.
- [x] 4.7 Add the e2e test `Unanswered e-signature request times out as provider unavailable`: with the timeout at 200, `createEnvelope` and `sign` for `SYN-TIMEOUT` each reject with `['esignature', 'timeout']` after at least 190 ms and in under 1000 ms. Verify: it passes, and Jest exits without an open-handle warning.
- [x] 4.8 Add the e2e test `Invalid e-signature timeout is refused`: with `ESIGNATURE_TIMEOUT_MS=soon`, compiling `AppModule` rejects with `ESIGNATURE_TIMEOUT_MS must be a positive whole number of milliseconds`. Verify: it passes.
- [x] 4.9 Add the e2e test `Live e-signature mode is refused outside production`: with `ESIGNATURE_MODE=live`, compiling rejects with `ESIGNATURE_MODE: live mode is not allowed outside production`. Verify: it passes.
- [x] 4.10 Add the e2e test `Production requires the e-signature provider mode`. With `NODE_ENV=production`, the core-banking, bureau, KYC, AML and fraud modes set, and `ESIGNATURE_MODE` unset, compiling rejects with `ESIGNATURE_MODE must be set in production`. Verify: it passes.
- [x] 4.11 Add the e2e test `Unknown e-signature provider mode is refused`: with `ESIGNATURE_MODE=mock`, compiling rejects with a message naming `simulated, sandbox, live`. Verify: it passes.
- [x] 4.12 Add the e2e test `E-signature mode without a provider is refused`: with `ESIGNATURE_MODE=sandbox`, compiling rejects with `no sandbox e-signature provider yet`. Verify: it passes.
- [x] 4.13 Add the e2e test `E-signature conformance suite passes the simulator and fails a broken provider`. Against the injected client with `{ signer: 'SYN-F1-PRIME' }` and `'simulated'`, it returns `[]`. Against `BrokenEsignature`, it returns failures naming `providerMode`, `sha256`, `unknown envelope` and `signer not on the envelope`. Verify: it passes.

## 5. Docs

- [x] 5.1 In `docs/integration-hub.md`, list `esignature/` with the other categories. Add one line saying that a category with a caller error (`EnvelopeNotFound`) lets it pass the guard instead of turning it into `ProviderUnavailable`. Verify: `pnpm format:check` passes.

## 6. Integration check

- [x] 6.1 Run `pnpm format:check && pnpm turbo run lint typecheck build test` and `pnpm exec openspec validate --all --strict`. Verify: both exit 0.
