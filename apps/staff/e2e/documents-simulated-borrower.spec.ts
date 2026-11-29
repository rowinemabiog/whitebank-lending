import { expect, test, type Page } from '@playwright/test';
import { offeredApplicant, referredApplication, requestedStatements } from './applicants';

async function openCase(page: Page, user: string, name: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const card = (page: Page, name: string) => page.getByRole('region', { name });
const borrowerCard = (page: Page) => card(page, 'Borrower side · simulated');
const simulate = (page: Page) =>
  borrowerCard(page).getByRole('button', { name: 'Simulate borrower action' }).click();
const currentStage = (page: Page) =>
  page.getByRole('list', { name: 'Stages' }).locator('[aria-current="step"]');

test('Officer simulates the upload from the case screen', async ({ page, request }) => {
  const referred = await referredApplication(request);
  await requestedStatements(request, referred);
  await openCase(page, 'Paolo Tan', referred.name);
  await expect(borrowerCard(page)).toContainText(
    'The borrower uploads the requested bank statements in the WhiteBank app.',
  );

  await simulate(page);

  await expect(borrowerCard(page)).toHaveCount(0);
  await expect(card(page, 'Bank statement analysis')).toContainText(
    '₱54,800 monthly, 3 of 3 months',
  );
  await expect(card(page, 'Activity history')).toContainText(
    'Uploaded bank statements · simulated by Paolo Tan',
  );
});

test('Approver simulates acceptance and signing from the case screen', async ({
  page,
  request,
}) => {
  const name = await offeredApplicant(request);
  await openCase(page, 'Rina Aquino', name);
  await expect(currentStage(page)).toHaveText('Offer');

  await simulate(page);
  await expect(async () => {
    await page.reload();
    await expect(borrowerCard(page)).toContainText(
      'The borrower e-signs the loan agreement, disclosure statement and promissory note.',
      { timeout: 1_000 },
    );
  }).toPass({ timeout: 15_000 });
  await simulate(page);

  await expect(async () => {
    await page.reload();
    await expect(currentStage(page)).toHaveText('Booking', { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(borrowerCard(page)).toHaveCount(0);
  const rows = card(page, 'Documents').getByRole('listitem');
  for (const [doc, status] of [
    ['Loan agreement', 'Signed'],
    ['Disclosure statement', 'Acknowledged'],
    ['Promissory note', 'Signed'],
  ])
    await expect(rows.filter({ hasText: doc })).toContainText(status);
});

test('The card is hidden when no action applies', async ({ page, request }) => {
  const referred = await referredApplication(request);
  await openCase(page, 'Paolo Tan', referred.name);

  await expect(card(page, 'Next action')).toBeVisible();
  await expect(borrowerCard(page)).toHaveCount(0);

  await requestedStatements(request, referred);
  await page.reload();
  await expect(borrowerCard(page)).toBeVisible();
});
