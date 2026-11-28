import { expect, test, type Page } from '@playwright/test';
import { signedApplicant } from './applicants';

const WAITING = 'Waiting for your check';
const card = (page: Page, name: string | RegExp) => page.getByRole('region', { name });
const row = (page: Page, cardName: string, text: string) =>
  card(page, cardName).getByRole('row').filter({ hasText: text });

async function openBookingAs(page: Page, user: string) {
  await page.context().clearCookies();
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'Booking', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Booking', level: 1 })).toBeVisible();
}

async function submittedByMarco(page: Page, name: string) {
  await openBookingAs(page, 'Marco Bautista');
  await expect(async () => {
    await page.reload();
    await expect(row(page, 'Ready to book', name)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await row(page, 'Ready to book', name).getByRole('link').click();
  await card(page, `Pre-booking checklist · ${name}`)
    .getByRole('button', { name: 'Submit booking for checker' })
    .click();
  await expect(row(page, 'Waiting for checker', name)).toBeVisible();
}

test('Approving from the booking screen books the loan', async ({ page, request }) => {
  const name = await signedApplicant(request);
  await submittedByMarco(page, name);

  await openBookingAs(page, 'Ella Reyes');
  await expect(card(page, /^Booking check · /)).toBeVisible();
  await row(page, WAITING, name).getByRole('link').click();
  await card(page, `Booking check · ${name}`)
    .getByRole('button', { name: 'Approve and book' })
    .click();

  const booked = page.getByText('Booked in core:').locator('..');
  await expect(booked).toContainText(/SIM-LN-[0-9A-F]{10} \(simulated\)/);
  await expect(booked).toContainText('Disbursed to SYN-ACCT-F1-0001');
  await expect(async () => {
    await page.reload();
    await expect(row(page, WAITING, name)).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
});

test('A core outage shows an error and keeps the booking waiting', async ({ page, request }) => {
  const name = await signedApplicant(request, 'SYN-ACCT-OUTAGE');
  await submittedByMarco(page, name);

  await openBookingAs(page, 'Ella Reyes');
  await row(page, WAITING, name).getByRole('link').click();
  await card(page, `Booking check · ${name}`)
    .getByRole('button', { name: 'Approve and book' })
    .click();

  await expect(
    page.getByRole('alert').filter({ hasText: 'Core banking is unavailable' }),
  ).toContainText('Nothing was disbursed');
  await expect(row(page, WAITING, name)).toBeVisible();
});
