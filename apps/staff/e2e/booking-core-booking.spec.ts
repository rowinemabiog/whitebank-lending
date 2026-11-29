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

async function approvedByElla(page: Page, name: string) {
  await submittedByMarco(page, name);
  await openBookingAs(page, 'Ella Reyes');
  await row(page, WAITING, name).getByRole('link').click();
  await card(page, `Booking check · ${name}`)
    .getByRole('button', { name: 'Approve and book' })
    .click();
  await expect(page.getByText('Booked in core:')).toBeVisible();
}

const schedule = (page: Page) => page.getByRole('table', { name: 'Repayment schedule' });
async function expectSchedule(page: Page) {
  await expect(schedule(page).locator('tbody tr')).toHaveCount(24);
  const totals = schedule(page).getByRole('row', { name: 'Totals' });
  await expect(totals).toContainText('150,000.00');
  await expect(totals).toContainText('43,200.00');
  await expect(totals).toContainText('193,200.00');
}

test('The booking screen shows the schedule after approval', async ({ page, request }) => {
  const name = await signedApplicant(request);

  await approvedByElla(page, name);

  await expectSchedule(page);
});

test("The booked card is titled with the applicant's name", async ({ page, request }) => {
  const name = await signedApplicant(request);

  await approvedByElla(page, name);
  await page.reload();

  await expect(card(page, `Pre-booking checklist · ${name}`)).toContainText('Booked in core');
});

test('The case page shows the booked loan', async ({ page, request }) => {
  const name = await signedApplicant(request);
  await approvedByElla(page, name);

  await page.context().clearCookies();
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Paolo Tan' }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await page.getByRole('link', { name: 'All', exact: true }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();

  const next = card(page, 'Next action');
  await expect(next).toContainText(/Core loan account\s*SIM-LN-[0-9A-F]{10}/);
  await expect(next).toContainText('Disbursed₱150,000.00');
  await expect(next).toContainText('Monthly₱8,050.00');
  await expect(next).toContainText('Paid toSYN-ACCT-F1-0001');
  await expect(next).toContainText(/Booked[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}/);
  await expect(next).toContainText('From core banking at booking · simulated');
  await expect(schedule(page)).toBeHidden();
  await next.getByText('Show repayment schedule').click();
  await expectSchedule(page);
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
