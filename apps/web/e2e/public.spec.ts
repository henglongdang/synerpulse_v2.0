import { expect, test, type Page } from '@playwright/test';
import { SAMPLE } from './helpers';

// The E2E API runs without DEMO_MODE (demo accounts would be locked for the other specs), so the
// public-demo availability endpoint is stubbed; the sample household itself is seeded as usual.
async function stubDemo(page: Page) {
  await page.route('**/api/demo', (route) => route.fulfill({ json: { enabled: true, email: SAMPLE.email, password: SAMPLE.password, resetHours: 24 } }));
}

test('the homepage and shared app links offer the demo (S4-6)', async ({ page }) => {
  await stubDemo(page);
  for (const path of ['/', '/ledger']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Explore the demo household' })).toBeVisible();
  }
  // A reload keeps the redirect's history state; the button must survive it too.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Explore the demo household' })).toBeVisible();

  // Signing in returns the visitor to the link they opened.
  await page.getByRole('button', { name: 'Explore the demo household' }).click();
  await expect(page).toHaveURL(/\/ledger$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Spend' })).toBeVisible();
});

test('the sign-in page has a main landmark and underlined inline links', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('main')).toBeVisible();
  const decoration = await page.getByRole('link', { name: 'Create an account' }).evaluate((a) => getComputedStyle(a).textDecorationLine);
  expect(decoration).toContain('underline');
});

test('opening the app without a connection explains why nothing loads (S4-14)', async ({ page }) => {
  await page.route('**/api/auth/session', (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/never stored on this device/)).toBeVisible();
  // Back online: it reloads by itself.
  await page.unroute('**/api/auth/session');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
