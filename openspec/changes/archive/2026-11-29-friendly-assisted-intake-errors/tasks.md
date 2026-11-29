# Tasks

## 1. Staff app

- [x] 1.1 Move the consent labels and terms versions to `apps/staff/lib/consents.ts`, shared by the form and the submit action. Verify: staff typecheck passes.
- [x] 1.2 In `app/(shell)/new-app/actions.ts`, translate the intake API's missing-consent, amount, tenor, income and core-unavailable refusals into officer-facing copy, falling back to "The application could not be submitted: <detail>". Verify: staff lint passes.
- [x] 1.3 Update the Playwright test `Submitting without consent shows the error` and add `Amount outside the product range shows the range in pesos` in `apps/staff/e2e/intake-assisted-application.spec.ts`. Verify: the spec file passes.
