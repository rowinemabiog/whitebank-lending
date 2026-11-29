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

async function fillCounter(page: Page, reason?: string) {
  const form = page.getByRole('region', { name: 'Recommend a decision' });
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
  await expect(
    page.getByText('AI recommendation: approve ₱100,000 over 36 months', { exact: false }),
  ).toBeVisible();

  await fillCounter(page, 'Verified income supports a higher amount');

  await expect(currentStage(page)).toHaveText('Approval');
  const first = page
    .getByRole('region', { name: 'Activity history' })
    .getByRole('listitem')
    .first();
  await expect(first).toContainText(
    'Paolo Tan · Recommended counter-offer ₱120,000 / 36 months · override: Verified income supports a higher amount',
  );
  const card = page.getByRole('region', { name: 'Recommendation' });
  await expect(card).toContainText('Counter-offer · ₱120,000 over 36 months');
  await expect(card).toContainText('Override: Verified income supports a higher amount');
  await expect(page.getByRole('button', { name: 'Send to approver' })).toHaveCount(0);
});

test('A missing reason code shows an error and keeps the case in review', async ({
  page,
  request,
}) => {
  const name = await referredApplicant(request);
  await openCase(page, 'Paolo Tan', name);

  await fillCounter(page);

  await expect(
    page.getByRole('alert').filter({ hasText: 'This differs from the AI recommendation' }),
  ).toHaveText('This differs from the AI recommendation. Choose a reason code.');
  await expect(currentStage(page)).toHaveText('Review');
});

test('An approver sees no recommend form', async ({ page }) => {
  await openCase(page, 'Rina Aquino', 'Synthetic Applicant Two');
  await expect(currentStage(page)).toHaveText('Review');
  await expect(page.getByRole('button', { name: 'Send to approver' })).toHaveCount(0);
});
