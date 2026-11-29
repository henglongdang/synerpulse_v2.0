import { expect, test } from '@playwright/test';
import { dialog, signIn } from './helpers';

// Session 6 features, end to end against the seeded sample household.

test('split an expense and see it under Split & settle', async ({ page }) => {
  await signIn(page);
  await page.goto('/ledger?q=Weekly%20groceries');
  await page.getByRole('row', { name: /Weekly groceries/ }).first().click();
  const drawer = dialog(page);
  await drawer.getByRole('tab', { name: /Split/ }).click();
  await drawer.getByRole('button', { name: 'Split this expense' }).click();
  await expect(drawer.getByText(/adds up/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Save split' }).click();
  await expect(drawer.getByText(/Each person’s share/)).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/household?tab=splits');
  await expect(page.getByRole('heading', { name: 'Who owes whom' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Weekly groceries' }).first()).toBeVisible();
  // The balances always net to zero, so someone is owed and someone owes.
  await expect(page.getByText('Is owed').first()).toBeVisible();
  await expect(page.getByText('Owes', { exact: true }).first()).toBeVisible();
});

test('record a settle-up payment from a suggestion', async ({ page }) => {
  await signIn(page);
  await page.goto('/household?tab=splits');
  const record = page.getByRole('button', { name: 'Record', exact: true }).first();
  await record.click();
  await dialog(page).getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
});

test('budget: week view and spending calendar', async ({ page }) => {
  await signIn(page);
  await page.goto('/budget');
  await expect(page.getByRole('heading', { name: 'Spending calendar' })).toBeVisible();
  await expect(page.getByRole('grid', { name: /Daily spending/ })).toBeVisible();
  // A day opens its details.
  await page.locator('.spend-cal-day').first().click();
  await expect(page.locator('.spend-cal-detail')).toBeVisible();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('heading', { name: /spent of weekly allowance/ })).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('heading', { name: /spent of weekly allowance/ })).toBeVisible();
});

test('planner: life-event template and the low-income range', async ({ page }) => {
  await signIn(page);
  await page.goto('/planner');
  await expect(page.getByText('Range if irregular income runs low')).toBeVisible();
  await page.getByRole('button', { name: /A new baby/ }).click();
  await expect(page.getByRole('button', { name: /^Remove:/ })).toHaveCount(3);
  await expect(page.getByText('With your changes')).toBeVisible();
});
