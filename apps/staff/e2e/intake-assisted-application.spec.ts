import { expect, test, type Page } from '@playwright/test';

const CUSTOMERS = {
  'Prime borrower: auto-approve': ['Synthetic Prime Borrower', 'SYN-F1-PRIME'],
  'Thin file: referred': ['Synthetic Thin-File Borrower', 'SYN-F2-THIN'],
  'Bureau outage: manual review': ['Synthetic Outage Borrower', 'SYN-BUREAU-OUTAGE'],
} as const;
type Label = keyof typeof CUSTOMERS;

const NEW_APP = 'New assisted application';
const currentStage = (page: Page) =>
  page.getByRole('list', { name: 'Stages' }).locator('[aria-current="step"]');

async function openAllApplications(page: Page, user: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await expect(page.getByRole('heading', { name: 'All applications', level: 1 })).toBeVisible();
}

async function fill(
  page: Page,
  label: Label,
  {
    amount,
    tenor,
    income,
    consent = true,
  }: Record<'amount' | 'tenor' | 'income', string> & {
    consent?: boolean;
  },
) {
  await openAllApplications(page, 'Paolo Tan');
  await page.getByRole('main').getByRole('link', { name: NEW_APP }).click();
  await expect(page.getByRole('heading', { name: NEW_APP, level: 1 })).toBeVisible();
  const [name, cif] = CUSTOMERS[label];
  await page
    .getByLabel('Existing customer (from core)')
    .selectOption({ label: `${label} · ${name} · ${cif}` });
  await page.getByLabel('Amount (₱)').fill(amount);
  await page.getByLabel('Tenor (months)').fill(tenor);
  await page.getByLabel('Declared monthly income (₱)').fill(income);
  if (consent)
    for (const c of [
      'Credit bureau check',
      'Data processing (Data Privacy Act)',
      'Terms and conditions',
    ])
      await page.getByLabel(c).check();
}

async function submitAndOpenCase(page: Page, label: Label) {
  await page.getByRole('button', { name: 'Submit application' }).click();
  await page.waitForURL(/\/case\//);
  await expect(page.getByRole('heading', { name: CUSTOMERS[label][0], level: 1 })).toBeVisible();
}

test('Officer starts an F1 application from the staff app', async ({ page }) => {
  const label = 'Prime borrower: auto-approve';
  await fill(page, label, { amount: '150000', tenor: '24', income: '78000' });
  const customer = page.getByRole('region', { name: '1 · Customer' });
  await expect(customer).toContainText('Synthetic Prime Borrower');
  await expect(customer.getByText('Simulated', { exact: true })).toBeVisible();
  await page.getByLabel('Purpose').fill('Home renovation');

  await submitAndOpenCase(page, label);

  await expect(currentStage(page)).toHaveText('Offer');
  await expect(page.getByText('Purpose: Home renovation')).toBeVisible();
});

test('Thin-file customer opens a referred case', async ({ page }) => {
  const label = 'Thin file: referred';
  await fill(page, label, { amount: '200000', tenor: '36', income: '56000' });

  await submitAndOpenCase(page, label);

  await expect(currentStage(page)).toHaveText('Review');
});

test('Bureau outage customer opens a case in review', async ({ page }) => {
  const label = 'Bureau outage: manual review';
  await fill(page, label, { amount: '100000', tenor: '12', income: '60000' });

  await submitAndOpenCase(page, label);

  await expect(currentStage(page)).toHaveText('Review');
  await expect(
    page.getByRole('region', { name: 'Checks' }).getByRole('row', { name: /Credit bureau/ }),
  ).toContainText('Unavailable');
});

test('Submitting without consent shows the error', async ({ page }) => {
  await fill(page, 'Prime borrower: auto-approve', {
    amount: '150000',
    tenor: '24',
    income: '78000',
    consent: false,
  });

  await page.getByRole('button', { name: 'Submit application' }).click();

  await expect(page.getByRole('region', { name: 'Submit' }).getByRole('alert')).toHaveText(
    'Tick every consent before submitting. Missing: Credit bureau check, Data processing (Data Privacy Act), Terms and conditions.',
  );
  await expect(page).toHaveURL(/\/new-app$/);
  await expect(page.getByRole('heading', { name: NEW_APP, level: 1 })).toBeVisible();
});

test('Approver sees no New assisted application button', async ({ page }) => {
  await openAllApplications(page, 'Rina Aquino');

  await expect(page.getByRole('link', { name: NEW_APP })).toHaveCount(0);
});

test('Amount outside the product range shows the range in pesos', async ({ page }) => {
  await fill(page, 'Prime borrower: auto-approve', {
    amount: '500000.01',
    tenor: '24',
    income: '78000',
  });

  await page.getByRole('button', { name: 'Submit application' }).click();

  await expect(page.getByRole('region', { name: 'Submit' }).getByRole('alert')).toHaveText(
    /^Amount must be between ₱20,000(\.00)? and ₱500,000(\.00)?\.$/,
  );
  await expect(page).toHaveURL(/\/new-app$/);
});
