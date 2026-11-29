import { expect, test, type Page } from '@playwright/test';
import { recommendedApplicant } from './applicants';

async function openApprovals(page: Page, user: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: user }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'Approvals', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approvals', level: 1 })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });

async function openCase(page: Page, name: string, tab?: 'Closed') {
  await page.getByRole('link', { name: 'All applications' }).click();
  if (tab) await page.getByRole('link', { name: tab }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const currentStage = (page: Page) =>
  page.getByRole('list', { name: 'Stages' }).locator('[aria-current="step"]');

test('Approver approves a counter-offer from the approvals screen', async ({ page, request }) => {
  const name = await recommendedApplicant(request);
  await openApprovals(page, 'Rina Aquino');
  await expect(page.getByText('Authority ₱1,000,000 · grades A–C')).toBeVisible();
  const r = row(page, name);
  await expect(r).toContainText('Counter-offer ₱120,000 / 36 months');
  await expect(r).toContainText('Override');
  await expect(r).toContainText('by Paolo Tan');

  await r.getByRole('button', { name: 'Approve' }).click();

  await expect(page.getByRole('status')).toHaveText('Approved. Offer sent to the borrower.');
  await expect(row(page, name)).toHaveCount(0);
  await openCase(page, name);
  await expect(currentStage(page)).toHaveText('Offer');
  await expect(
    page.getByRole('region', { name: 'Activity history' }).getByRole('listitem').first(),
  ).toContainText('Rina Aquino · Approved counter-offer ₱120,000 / 36 months within authority');
});

test('An approval above authority shows an alert and keeps the case waiting', async ({
  page,
  request,
}) => {
  const name = await recommendedApplicant(request, 'SYN-OUTAGE');
  await openApprovals(page, 'Rina Aquino');

  await row(page, name).getByRole('button', { name: 'Approve' }).click();

  await expect(page.getByRole('alert').filter({ hasText: /^Above your authority/ })).toBeVisible();
  await expect(row(page, name)).toHaveCount(1);
});

test('Approver returns a case from the approvals screen', async ({ page, request }) => {
  const name = await recommendedApplicant(request);
  await openApprovals(page, 'Rina Aquino');

  await row(page, name).getByRole('button', { name: 'Return' }).click();

  await expect(page.getByRole('status')).toHaveText('Returned to the officer.');
  await expect(row(page, name)).toHaveCount(0);
  await openCase(page, name);
  await expect(currentStage(page)).toHaveText('Review');
});

test('Approver declines a decline recommendation from the approvals screen', async ({
  page,
  request,
}) => {
  const name = await recommendedApplicant(request, 'SYN-F2-THIN', 'decline');
  await openApprovals(page, 'Rina Aquino');
  const r = row(page, name);
  await expect(r).toContainText('Decline');
  await expect(r.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Decline this application?' });

  await r.getByRole('button', { name: 'Decline' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, name)).toHaveCount(1);

  await r.getByRole('button', { name: 'Decline' }).click();
  await expect(dialog).toContainText(
    'The borrower sees a plain-language decline with reason codes and no internal scores.',
  );
  await dialog.getByRole('button', { name: 'Decline' }).click();

  await expect(page.getByRole('status')).toHaveText('Declined.');
  await expect(row(page, name)).toHaveCount(0);
  await openCase(page, name, 'Closed');
  await expect(currentStage(page)).toHaveText('Declined');
  await expect(
    page.getByRole('region', { name: 'Activity history' }).getByRole('listitem').first(),
  ).toContainText('Rina Aquino · Declined by approver');
});

test('Compliance sees the approvals list without buttons', async ({ page, request }) => {
  const name = await recommendedApplicant(request);
  await openApprovals(page, 'Diane Yu');

  await expect(row(page, name)).toContainText('Counter-offer ₱120,000 / 36 months');
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Return' })).toHaveCount(0);
});
