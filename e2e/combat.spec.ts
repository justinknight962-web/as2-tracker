import { expect, test } from '@playwright/test';
import { freshApp, go, watchErrors } from './helpers';

test('demo fight is labelled, measured and saved to history', async ({ page }) => {
  const errors = watchErrors(page);
  await freshApp(page);
  await go(page, 'dps');
  await expect(page.getByText('Live game combat data is unavailable')).toBeVisible();
  await page.getByRole('button', { name: 'Start demo fight' }).click();
  await expect(page.getByText('Demo Daeva (you)').first()).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('Demo data').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /End and save/ }).click();
  await page.getByRole('button', { name: 'Stop demo' }).click();

  await go(page, 'history');
  const table = page.getByRole('table').first();
  await expect(table).toContainText('Demo: Training Construct');
  await table.getByText('Demo: Training Construct').click();
  await expect(page.getByText('Demo Daeva (you)').first()).toBeVisible();
  await expect(page.getByText('Demo data').first()).toBeVisible();
  // Reopens after a restart.
  await page.reload();
  await expect(page.getByText('Demo Daeva (you)').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('demo fights are refused when demo data is turned off', async ({ page }) => {
  await freshApp(page, { demoMode: false });
  await go(page, 'dps');
  await expect(page.getByRole('button', { name: 'Start demo fight' })).toBeDisabled();
});
