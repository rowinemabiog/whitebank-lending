import { expect, test, type Page } from '@playwright/test';
import { counterOfferedApplicant, referredApplication } from './applicants';

async function openCase(page: Page, name: string, tab?: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Paolo Tan' }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.getByRole('link', { name: 'All applications' }).click();
  if (tab) await page.getByRole('link', { name: tab }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const card = (page: Page, name: string) => page.getByRole('region', { name });

test('The F1 case shows 742 (A), all rules passed and simulated badges', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant Three');
  await expect(page.getByText('Auto-approved.')).toBeVisible();
  const summary = card(page, 'Decision summary');
  await expect(summary).toContainText('742');
  await expect(
    summary.getByRole('img', { name: "Score 742 on the rule set's bands" }),
  ).toBeVisible();
  await expect(summary).toContainText(
    'Bands from rule set PL v1: decline below 600 · refer 600–699 · approve 700+',
  );
  await expect(summary.getByText('A', { exact: true })).toBeVisible();
  await expect(summary).toContainText('₱150,000 over 24 months at 14.40%');
  const rules = card(page, 'Policy rule results').getByRole('listitem');
  await expect(rules).toHaveCount(9);
  await expect(rules.filter({ hasText: 'Passed:' })).toHaveCount(9);
  const checks = card(page, 'Checks')
    .getByRole('row')
    .filter({ has: page.getByRole('cell') });
  await expect(checks).toHaveCount(5);
  await expect(checks.filter({ hasText: 'Simulated' })).toHaveCount(5);
});

test('The F6 case shows the knockout and Not scored, with no actions', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant Four', 'Closed');
  await expect(page.getByText('Auto-declined.')).toBeVisible();
  await expect(page.getByText(/No sanctions match failed/)).toBeVisible();
  await expect(card(page, 'Decision summary')).toContainText('Not scored');
  await expect(
    card(page, 'Policy rule results')
      .getByRole('listitem')
      .filter({ hasText: 'No sanctions match' }),
  ).toContainText('Failed:');
  await expect(card(page, 'Checks').getByRole('row').filter({ hasText: 'AML' })).toContainText(
    'Match: OFAC SDN (simulated)',
  );
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
});

test('History appears newest first', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant Five', 'Closed');
  const entries = card(page, 'Activity history').getByRole('listitem');
  await expect(entries).toHaveCount(6);
  await expect(entries.first()).toContainText('Loan booked in core');
  await expect(entries.last()).toContainText('Application submitted from branch');
});

test('An undecided case says it is not decided yet', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant One');
  await expect(card(page, 'Decision summary')).toContainText('Not decided yet');
  await expect(
    page.getByRole('list', { name: 'Stages' }).locator('[aria-current="step"]'),
  ).toHaveText('Submitted');
  await expect(card(page, 'Policy rule results')).toHaveCount(0);
  await expect(card(page, 'Checks')).toHaveCount(0);
});

const facts = (page: Page, text: RegExp) => page.getByText(text);

test("The case header shows a counter-offer's terms and the request", async ({ page, request }) => {
  const name = await counterOfferedApplicant(request);
  await openCase(page, name);
  await expect(
    facts(page, /^Personal loan · ₱120,000 over 36 months · requested ₱200,000$/),
  ).toBeVisible();
});

test('A case before an offer shows its requested terms', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant One');
  await expect(facts(page, /^Personal loan · Requested ₱150,000 over 24 months$/)).toBeVisible();
});

test('An offer equal to the request shows no requested text', async ({ page }) => {
  await openCase(page, 'Synthetic Applicant Three');
  await expect(facts(page, /^Personal loan · ₱150,000 over 24 months$/)).toBeVisible();
});

test('An outage case badges its unavailable checks Simulated', async ({ page, request }) => {
  const { name } = await referredApplication(request, 'SYN-OUTAGE');
  await openCase(page, name);
  const bureau = card(page, 'Checks').getByRole('row').filter({ hasText: 'Credit bureau' });
  await expect(bureau).toContainText('Simulated');
  await expect(bureau).toContainText('Unavailable (outage)');
});
