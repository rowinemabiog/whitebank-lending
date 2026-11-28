import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiUrl, channelClient } from '../playwright.config';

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

async function signedApplicant(request: APIRequestContext): Promise<string> {
  const token = await request.post(`${apiUrl}/v1/oauth/token`, {
    form: {
      grant_type: 'client_credentials',
      client_id: channelClient.id,
      client_secret: channelClient.secret,
    },
  });
  expect(token.status()).toBe(200);
  const headers = {
    Authorization: `Bearer ${(await token.json()).access_token}`,
    'X-Customer-Ref': 'SYN-F1-PRIME',
  };
  const fullName = `Synthetic Booking Applicant ${Date.now()}`;
  const submitted = await request.post(`${apiUrl}/v1/applications`, {
    headers,
    data: {
      productCode: 'PL',
      amount: '150000.00',
      tenorMonths: 24,
      declaredMonthlyIncome: '78000.00',
      applicant: { fullName, birthDate: '1988-04-12' },
      disbursementAccountRef: 'SYN-ACCT-F1-0001',
      channel: 'mobile',
      consents: [
        { type: 'credit_check', termsVersion: 'CC-2026.1' },
        { type: 'data_processing', termsVersion: 'DP-2026.1' },
        { type: 'terms', termsVersion: 'TC-2026.1' },
      ],
    },
  });
  expect(submitted.status()).toBe(201);
  const id = (await submitted.json()).id as string;
  const accept = { acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'mobile' };
  await expect
    .poll(
      async () =>
        (
          await request.post(`${apiUrl}/v1/applications/${id}/offer/acceptance`, {
            headers,
            data: accept,
          })
        ).status(),
      { timeout: 15_000 },
    )
    .toBe(201);
  await expect
    .poll(
      async () =>
        (await request.post(`${apiUrl}/v1/applications/${id}/signature`, { headers })).status(),
      { timeout: 15_000 },
    )
    .toBeLessThan(300);
  return fullName;
}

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
