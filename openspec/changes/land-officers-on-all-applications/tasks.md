## 1. Landing map

- [ ] 1.1 In `apps/staff/lib/nav.ts`, set the `LANDING` entries for `branch` and `officer` to `apps`

## 2. Tests

- [ ] 2.1 Update the Playwright test "Each role lands on its landing page" in `apps/staff/e2e/platform-staff-shell.spec.ts`: Grace Lim and Paolo Tan land on `/apps`; every other persona unchanged
- [ ] 2.2 Update the Playwright test "A route outside the role's navigation goes to the landing page": Grace Lim opening `/audit` ends on `/apps`
- [ ] 2.3 Update the Playwright test "An unknown route shows not found": the link is "Go to All applications" with href `/apps`
- [ ] 2.4 Confirm the unchanged Scenario "Opening the root goes to the landing page" still passes
