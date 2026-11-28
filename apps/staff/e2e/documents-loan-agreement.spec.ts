import { expect, test, type Page } from '@playwright/test';

async function openCase(page: Page, name: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Paolo Tan' }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const documents = (page: Page) => page.getByRole('region', { name: 'Documents' });

test('Case page shows the signed documents labelled simulated', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant Eleven');
  const rows = documents(page).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  for (const [name, status] of [
    ['Loan agreement', 'Signed'],
    ['Disclosure statement', 'Acknowledged'],
    ['Promissory note', 'Signed'],
  ]) {
    const row = rows.filter({ hasText: name });
    await expect(row).toContainText(status);
    await expect(row).toContainText('Simulated');
    await expect(row).toContainText('Hash verified');
    await expect(row).not.toContainText('Hash mismatch');
  }
  await expect(documents(page)).toContainText(/Signed .+ · Envelope [0-9a-f-]{36}/);
});

test('Case page without documents says so', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant Three');
  await expect(documents(page)).toContainText('No documents yet.');
});
