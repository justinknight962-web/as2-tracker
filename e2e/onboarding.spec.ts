import { expect, test } from '@playwright/test';
import { activeCharacter, watchErrors } from './helpers';

test('first run: onboarding creates a character and opens the dashboard', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
  await expect(page.getByText(/never reads game memory/)).toBeVisible();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByLabel('Character name').fill('Aria');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /^Next/ }).click();
  // The privacy step cannot be skipped.
  await expect(page.getByRole('button', { name: /^Next/ })).toBeDisabled();
  await page.getByLabel('I understand how my data is handled.').check();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Open AS2 Tracker' }).click();

  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Browser preview')).toBeVisible();
  await expect(activeCharacter(page)).toHaveText(/Aria/);
  // Survives a restart.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('every section opens without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.evaluate(async () => {
    // Same module instance the app uses (served by the Vite dev server).
    const url = '/src/services/mock.ts';
    const m = (await import(/* @vite-ignore */ url)) as typeof import('../src/services/mock');
    m.mockReset();
    await m.mockInvoke('settings_save', { settings: { ...m.defaultSettings(), onboarded: true } });
  });
  await page.reload();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toBeVisible();
  const links = await nav.getByRole('listitem').getByRole('button').all();
  expect(links.length).toBe(16);
  for (const link of links) {
    const name = (await link.innerText()).trim();
    await link.click();
    await expect(link, name).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main h1').first(), name).toBeVisible();
  }
  expect(errors).toEqual([]);
});
