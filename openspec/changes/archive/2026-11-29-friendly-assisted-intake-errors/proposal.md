# Proposal

## Why

Issue #72: the staff `new-app` screen showed the intake API's developer text to the loan officer, for example "Missing consents: credit_check, data_processing, terms" and "amount must be from 20000.00 to 500000.00". The officer needs messages in the screen's own words.

## What Changes

- The staff app translates the intake API's known refusals into officer-facing copy. A missing consent shows "Tick every consent before submitting.", and an amount out of range shows the product's range in pesos. Tenor, income and core-unavailable refusals get plain sentences, and any other refusal is shown after "The application could not be submitted:".
- The API's own messages are unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `intake-assisted-application`: the screen's refusal message is in the officer's words. The missing-consent Scenario no longer names each consent, and a new Scenario covers the amount range.

## Impact

- **Staff app:** `app/(shell)/new-app/actions.ts`, and a shared `lib/consents.ts` for the consent labels and terms versions.
- **API, database, contract:** none.
- **Dependencies:** none.
