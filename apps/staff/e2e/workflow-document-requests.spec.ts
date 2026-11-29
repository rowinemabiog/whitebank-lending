import { expect, test, type Page } from '@playwright/test';
import { referredApplication, requestedStatements } from './applicants';

async function openCase(page: Page, user: string, name: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const WAITING = 'Waiting for the borrower. Requested: Bank statements, 3 months.';
const currentStage = (page: Page) =>
  page.getByRole('list', { name: 'Stages' }).locator('[aria-current="step"]');
const next = (page: Page) => page.getByRole('region', { name: 'Next action' });

test('Officer requests bank statements from the case screen', async ({ page, request }) => {
  const { name } = await referredApplication(request);
  await openCase(page, 'Paolo Tan', name);
  await page.getByRole('button', { name: 'Request documents' }).click();
  const dialog = page.getByRole('dialog', { name: 'Request documents from the borrower' });
  await expect(dialog).toContainText('Bank statements, last 3 months');
  await expect(dialog).toContainText("The request appears in the borrower's app.");

  await dialog.getByRole('button', { name: 'Send request' }).click();

  await expect(next(page)).toContainText(WAITING);
  await expect(next(page).getByRole('button')).toHaveCount(0);
  await expect(currentStage(page)).toHaveText('Review');
  await expect(
    page.getByRole('region', { name: 'Activity history' }).getByRole('listitem').first(),
  ).toContainText('Paolo Tan · Requested bank statements, 3 months');
});

test('An approver sees no request button', async ({ page }) => {
  await openCase(page, 'Rina Aquino', 'Synthetic Applicant Two');
  await expect(page.getByRole('button', { name: 'Request documents' })).toHaveCount(0);
});

test('An open request shows the waiting message', async ({ page, request }) => {
  const referred = await referredApplication(request);
  await requestedStatements(request, referred);

  await openCase(page, 'Rina Aquino', referred.name);

  await expect(next(page)).toContainText(WAITING);
  await expect(next(page).getByRole('button')).toHaveCount(0);
});
