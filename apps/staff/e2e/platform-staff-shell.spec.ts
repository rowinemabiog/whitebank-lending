import { expect, test, type Page } from '@playwright/test';
import { apiUrl } from '../playwright.config';

async function signIn(page: Page, displayName: string) {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: displayName }).click();
  await page.waitForURL((url) => url.pathname !== '/sign-in');
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

async function sessionToken(page: Page) {
  const cookie = (await page.context().cookies()).find((c) => c.name === 'wb_session');
  return cookie!.value;
}

test('Sign-in page lists the simulated personas', async ({ page }) => {
  await page.goto('/sign-in');
  for (const [name, title] of [
    ['Grace Lim', 'Branch officer'],
    ['Paolo Tan', 'Loan officer / credit analyst'],
    ['Rina Aquino', 'Approver'],
    ['Marco Bautista', 'Loan operations'],
    ['Ella Reyes', 'Loan operations supervisor'],
    ['Jun Ramos', 'Collections'],
    ['Celia Ortiz', 'Credit risk manager'],
    ['Diane Yu', 'Compliance / audit'],
    ['Leo Santiago', 'Tenant administrator'],
  ]) {
    await expect(page.getByRole('button', { name: `${name} ${title}`, exact: true })).toBeVisible();
  }
});

test('Unauthenticated visitor is sent to sign-in', async ({ page }) => {
  await page.goto('/queues');
  await expect(page).toHaveURL('/sign-in');
});

test('Visitor with a revoked session is sent to sign-in', async ({ page, request }) => {
  await signIn(page, 'Grace Lim');
  const res = await request.delete(`${apiUrl}/v1/auth/sessions/current`, {
    headers: { Authorization: `Bearer ${await sessionToken(page)}` },
  });
  expect(res.status()).toBe(204);
  await page.goto('/queues');
  await expect(page).toHaveURL('/sign-in');
});

test('Each role lands on its landing page', async ({ page }) => {
  for (const [name, landing] of [
    ['Grace Lim', '/queues'],
    ['Paolo Tan', '/queues'],
    ['Rina Aquino', '/approvals'],
    ['Marco Bautista', '/booking'],
    ['Ella Reyes', '/booking'],
    ['Jun Ramos', '/collector'],
    ['Celia Ortiz', '/dash-decision'],
    ['Diane Yu', '/audit'],
    ['Leo Santiago', '/products'],
  ]) {
    await signIn(page, name);
    await expect(page).toHaveURL(landing);
  }
});

test('Opening the root goes to the landing page', async ({ page }) => {
  await signIn(page, 'Rina Aquino');
  await page.goto('/');
  await expect(page).toHaveURL('/approvals');
});

test('Branch officer sees only My work and Applications', async ({ page }) => {
  await signIn(page, 'Grace Lim');
  await expect(nav(page).getByRole('heading')).toHaveText(['My work', 'Applications']);
  await expect(nav(page).getByRole('link')).toHaveText([
    'Work queues',
    'SLA watch',
    'All applications',
    'New assisted application',
    'Email and file intake',
  ]);
});

test('Compliance sees every group', async ({ page }) => {
  await signIn(page, 'Diane Yu');
  await expect(nav(page).getByRole('heading')).toHaveText([
    'My work',
    'Applications',
    'Closing and booking',
    'Collateral',
    'Collections',
    'Reports',
    'Compliance',
    'Configuration',
  ]);
  await expect(nav(page).getByRole('link', { name: 'Agency assignment' })).toHaveCount(0);
});

test("A route outside the role's navigation goes to the landing page", async ({ page }) => {
  await signIn(page, 'Grace Lim');
  await page.goto('/audit');
  await expect(page).toHaveURL('/queues');
});

test('An unknown route shows not found', async ({ page }) => {
  await signIn(page, 'Grace Lim');
  for (const address of ['/no-such-screen', '/queues/no-such-record']) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Not found');
    await expect(page.getByRole('link', { name: 'Go to Work queues' })).toHaveAttribute(
      'href',
      '/queues',
    );
  }
});

test('An unbuilt screen says it is not in this release', async ({ page }) => {
  await signIn(page, 'Grace Lim');
  await page.goto('/sla');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('SLA watch');
  await expect(main.getByText('My work', { exact: true })).toBeVisible();
  await expect(main.getByText('Not in this release')).toBeVisible();
});

test('Header shows the tenant name and signed-in user', async ({ page }) => {
  await signIn(page, 'Rina Aquino');
  const header = page.getByRole('banner');
  await expect(header.getByText('Kalinaw Bank', { exact: true })).toBeVisible();
  await expect(header.getByText('Approver', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('complementary').getByText('Rina Aquino', { exact: true }),
  ).toBeVisible();
});

test('Compliance sees the read-only notice', async ({ page }) => {
  await signIn(page, 'Diane Yu');
  await page.goto('/products');
  await expect(page.getByText('Read-only access')).toBeVisible();
  await signIn(page, 'Celia Ortiz');
  await page.goto('/products');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByText('Read-only access')).toHaveCount(0);
});

test('Sign out clears the session and returns to sign-in', async ({ page, request }) => {
  await signIn(page, 'Marco Bautista');
  const token = await sessionToken(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/sign-in');
  await page.goto('/booking');
  await expect(page).toHaveURL('/sign-in');
  const me = await request.get(`${apiUrl}/v1/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(me.status()).toBe(401);
});
