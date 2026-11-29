import { expect, test, type Page } from '@playwright/test';
import { referredApplicant } from './applicants';

async function openCase(page: Page, user: string, name: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const currentStage = (page: Page) =>
  page.getByRole('list', { name: 'Stages' }).locator('[aria-current="step"]');

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Recommend a decision' });

async function fillCounter(page: Page, reason?: string) {
  const form = dialog(page);
  await form.getByLabel('Recommendation', { exact: true }).selectOption({ label: 'Counter-offer' });
  await form.getByLabel('Amount (₱)').fill('120000');
  await form.getByLabel('Tenor (months)').fill('36');
  if (reason) await form.getByLabel(/^Reason code/).selectOption({ label: reason });
  await form.getByLabel('Rationale').fill('Statements confirm salary; repayments stay low.');
  await form.getByRole('button', { name: 'Send to approver' }).click();
}

test('Officer sends a counter-offer from the case screen', async ({ page, request }) => {
  const name = await referredApplicant(request);
  await openCase(page, 'Paolo Tan', name);
  await page.getByRole('button', { name: 'Recommend decision' }).click();
  await expect(dialog(page)).toContainText('AI recommendation: approve ₱100,000 over 36 months');

  await fillCounter(page, 'Verified income supports a higher amount');

  await expect(currentStage(page)).toHaveText('Approval');
  const first = page
    .getByRole('region', { name: 'Activity history' })
    .getByRole('listitem')
    .first();
  await expect(first).toContainText(
    'Paolo Tan · Recommended counter-offer ₱120,000 / 36 months · override: Verified income supports a higher amount',
  );
  const next = page.getByRole('region', { name: 'Next action' });
  await expect(next).toContainText(
    'Paolo Tan recommends a counter-offer of ₱120,000 over 36 months',
  );
  await expect(next).toContainText('Override reason: Verified income supports a higher amount');
  await expect(page.getByRole('button', { name: 'Recommend decision' })).toHaveCount(0);
});

test('A missing reason code shows an error and keeps the case in review', async ({
  page,
  request,
}) => {
  const name = await referredApplicant(request);
  await openCase(page, 'Paolo Tan', name);
  await page.getByRole('button', { name: 'Recommend decision' }).click();
  const form = dialog(page);
  await form.getByLabel('Recommendation', { exact: true }).selectOption({ label: 'Decline' });
  await form.getByLabel('Rationale').fill('Risk is higher than the thin file shows.');
  await form.getByRole('button', { name: 'Send to approver' }).click();

  await expect(form.getByRole('alert')).toHaveText(
    'This differs from the AI recommendation. Choose a reason code.',
  );
  await expect(form.getByLabel('Recommendation', { exact: true })).toHaveValue('decline');
  await expect(form.getByLabel('Rationale')).toHaveValue(
    'Risk is higher than the thin file shows.',
  );
  await expect(currentStage(page)).toHaveText('Review');
});

test('An approver sees no recommend form', async ({ page }) => {
  await openCase(page, 'Rina Aquino', 'Synthetic Applicant Two');
  await expect(currentStage(page)).toHaveText('Review');
  await expect(page.getByRole('button', { name: 'Recommend decision' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Next action' })).toContainText(
    'No action for your role at this stage.',
  );
});
