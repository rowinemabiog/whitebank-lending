import { expect, test, type Page } from '@playwright/test';
import { signedApplicant } from './applicants';

async function openBooking(page: Page) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Marco Bautista' }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'Booking', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Booking', level: 1 })).toBeVisible();
}

const card = (page: Page, name: string | RegExp) => page.getByRole('region', { name });
const row = (page: Page, cardName: string, text: string) =>
  card(page, cardName).getByRole('row').filter({ hasText: text });
const LABELS = [
  'Approvals complete',
  'Documents signed',
  'KYC passed',
  'Disbursement account present',
];
const SUBMIT = { name: 'Submit booking for checker' };

test('Booking screen shows a ready case with its passing checklist', async ({ page }) => {
  await openBooking(page);
  const eleven = row(page, 'Ready to book', 'Synthetic Applicant Eleven');
  await expect(eleven).toContainText('Personal loan');
  await expect(eleven).toContainText('₱150,000');
  await eleven.getByRole('link').click();
  const checklist = card(page, 'Pre-booking checklist · Synthetic Applicant Eleven');
  const items = checklist.getByRole('listitem');
  await expect(items).toHaveCount(4);
  for (const [i, label] of LABELS.entries()) {
    await expect(items.nth(i)).toContainText(label);
    await expect(items.nth(i)).toContainText('Passed');
  }
  await expect(checklist.getByRole('button', SUBMIT)).toBeEnabled();
});

test('Submitting from the booking screen moves the case to Waiting for checker', async ({
  page,
  request,
}) => {
  const name = await signedApplicant(request);
  await openBooking(page);
  await expect(async () => {
    await page.reload();
    await expect(row(page, 'Ready to book', name)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await row(page, 'Ready to book', name).getByRole('link').click();

  await card(page, `Pre-booking checklist · ${name}`).getByRole('button', SUBMIT).click();

  const waiting = row(page, 'Waiting for checker', name);
  await expect(waiting).toContainText('Marco Bautista');
  await expect(waiting).toContainText(/bk-[0-9a-f-]{36}/);
  await expect(row(page, 'Ready to book', name)).toHaveCount(0);
});
