import { expect, test, type Page } from '@playwright/test';

// The second test reviews Six, so it stays after the first; the API server re-seeds Six as open.
async function openAmlEscalations(page: Page) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Diane Yu' }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'AML escalations' }).click();
  await expect(page.getByRole('heading', { name: 'AML escalations' })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });
const EXPORT = { name: 'Mark reviewed and export' };

test('AML escalations shows open and exported escalations', async ({ page }) => {
  await openAmlEscalations(page);
  const six = row(page, 'Synthetic Applicant Six');
  for (const text of ['OFAC SDN (simulated)', '94% name match (synthetic)', 'Open'])
    await expect(six).toContainText(text);
  await expect(six.getByRole('button', EXPORT)).toBeVisible();
  const seven = row(page, 'Synthetic Applicant Seven');
  for (const text of ['Exported to AML system (simulated)', 'Diane Yu'])
    await expect(seven).toContainText(text);
  await expect(seven.getByRole('button', EXPORT)).toHaveCount(0);
});

test('Compliance marks an escalation reviewed and exported', async ({ page }) => {
  await openAmlEscalations(page);
  const six = row(page, 'Synthetic Applicant Six');
  await six.getByRole('button', EXPORT).click();
  await expect(six).toContainText('Exported to AML system (simulated)');
  await expect(six).toContainText('Diane Yu');
  await expect(six.locator('small')).toHaveText(/\d/);
  await expect(six.getByRole('button', EXPORT)).toHaveCount(0);
});
