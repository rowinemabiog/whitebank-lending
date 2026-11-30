## 1. Landing map

- [x] 1.1 In `apps/staff/lib/nav.ts`, set the `LANDING` entry for `compliance` to `aml`

## 2. Tests

- [x] 2.1 Update the Playwright test "Each role lands on its landing page" in `apps/staff/e2e/platform-staff-shell.spec.ts`: Diane Yu lands on `/aml`; every other persona unchanged
- [x] 2.2 Confirm the unchanged Scenario "Opening the root goes to the landing page" still passes
