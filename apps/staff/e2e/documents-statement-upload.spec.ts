import { expect, test, type Page } from '@playwright/test';
import { referredApplication, uploadedStatements } from './applicants';

async function openCase(page: Page, user: string, name: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const card = (page: Page, name: string) => page.getByRole('region', { name });

test('The case screen shows the F2 analysis labelled simulated', async ({ page, request }) => {
  const referred = await referredApplication(request);
  await uploadedStatements(request, referred, 3);

  await openCase(page, 'Paolo Tan', referred.name);

  const analysis = card(page, 'Bank statement analysis');
  await expect(analysis).toContainText('Simulated');
  await expect(analysis).toContainText('₱54,800 monthly, 3 of 3 months');
  await expect(analysis).toContainText('₱6,000 monthly');
  await expect(analysis).toContainText('₱18,450');
  await expect(analysis.getByText('Returned items').locator('+ dd')).toHaveText('0');
  const documents = card(page, 'Documents');
  await expect(documents.getByText('Received')).toHaveCount(3);
  await expect(
    card(page, 'Next action').getByRole('button', { name: 'Recommend decision' }),
  ).toBeVisible();
});

test('The case screen shows Analysis unavailable after an outage', async ({ page, request }) => {
  const referred = await referredApplication(request, 'SYN-OUTAGE');
  await uploadedStatements(request, referred, 1);

  await openCase(page, 'Paolo Tan', referred.name);

  const analysis = card(page, 'Bank statement analysis');
  await expect(analysis).toContainText('Analysis unavailable');
  await expect(analysis).not.toContainText('Simulated');
  await expect(card(page, 'Documents').getByText('Received')).toHaveCount(1);
});
