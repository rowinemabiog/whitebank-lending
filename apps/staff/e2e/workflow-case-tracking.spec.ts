import { expect, test, type Page } from '@playwright/test';
import { counterOfferedApplicant } from './applicants';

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
  await expect(row(page, 'Synthetic Applicant Five')).not.toContainText(/requested/i);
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

test("All applications shows a counter-offer's terms and the request", async ({
  page,
  request,
}) => {
  const name = await counterOfferedApplicant(request);
  await openAllApplications(page);
  const r = row(page, name);
  await expect(r).toContainText('₱120,000');
  await expect(r).toContainText('36 months · requested ₱200,000');
});

test('All applications labels a request and omits it from a matching offer', async ({ page }) => {
  await openAllApplications(page);
  const one = row(page, 'Synthetic Applicant One');
  await expect(one).toContainText('₱150,000');
  await expect(one).toContainText('Requested · 24 months');
  const three = row(page, 'Synthetic Applicant Three');
  await expect(three).toContainText('₱150,000');
  await expect(three).toContainText('24 months');
  await expect(three).not.toContainText(/requested/i);
});
