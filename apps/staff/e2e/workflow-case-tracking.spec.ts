import { expect, test, type Page } from '@playwright/test';

async function openAllApplications(page: Page) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Paolo Tan' }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await expect(page.getByRole('heading', { name: 'All applications' })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });

test('All applications shows in-progress cases', async ({ page }) => {
  await openAllApplications(page);
  await expect(page.getByRole('link', { name: 'In progress' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  for (const [name, stage] of [
    ['Synthetic Applicant One', 'Submitted'],
    ['Synthetic Applicant Two', 'Review'],
    ['Synthetic Applicant Three', 'Offer'],
    ['Synthetic Applicant Eleven', 'Booking'],
  ])
    await expect(row(page, name)).toContainText(stage);
  await expect(row(page, 'Synthetic Applicant Four')).toHaveCount(0);
  await expect(row(page, 'Synthetic Applicant Five')).toHaveCount(0);
});

test('Closed tab shows declined and disbursed cases', async ({ page }) => {
  await openAllApplications(page);
  await page.getByRole('link', { name: 'Closed' }).click();
  await expect(page.getByRole('link', { name: 'Closed' })).toHaveAttribute('aria-current', 'page');
  await expect(row(page, 'Synthetic Applicant Four')).toContainText('Declined');
  await expect(row(page, 'Synthetic Applicant Five')).toContainText('Disbursed');
  for (const name of ['One', 'Two', 'Three', 'Eleven'])
    await expect(row(page, `Synthetic Applicant ${name}`)).toHaveCount(0);
});

test('All tab shows every case', async ({ page }) => {
  await openAllApplications(page);
  await page.getByRole('link', { name: 'All', exact: true }).click();
  await expect(page.getByRole('link', { name: 'All', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Eleven'])
    await expect(row(page, `Synthetic Applicant ${name}`)).toHaveCount(1);
  const one = row(page, 'Synthetic Applicant One');
  for (const text of ['Personal loan', 'Mobile app', '₱150,000', '24 months'])
    await expect(one).toContainText(text);
});
