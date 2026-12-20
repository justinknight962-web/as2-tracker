import { expect, test } from '@playwright/test';
import { activeCharacter, freshApp, go, watchErrors } from './helpers';

test('characters: add a second character and switch to it', async ({ page }) => {
  const errors = watchErrors(page);
  await freshApp(page);
  await go(page, 'characters');
  await page.getByRole('button', { name: 'Add character' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Bram');
  await dialog.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('main').getByText('Bram').first()).toBeVisible();
  await page.getByRole('button', { name: 'Set active' }).click();
  await expect(activeCharacter(page)).toHaveText(/Bram/);
  await page.reload();
  await expect(activeCharacter(page)).toHaveText(/Bram/);
  expect(errors).toEqual([]);
});

test('daily tasks: progress is kept and shared on the server', async ({ page }) => {
  await freshApp(page, { characters: ['Aria', 'Bram'] });
  await go(page, 'tasks');
  await page.getByRole('button', { name: 'Add one to Duty Missions' }).click();
  await page.getByRole('button', { name: 'Add one to Duty Missions' }).click();
  await expect(page.getByText('2 / 5')).toBeVisible();
  await page.getByRole('button', { name: 'Mark Nightmare done' }).click();
  await expect(page.getByRole('button', { name: 'Mark Nightmare not done' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('2 / 5')).toBeVisible();
  await page.getByRole('tab', { name: 'All characters' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Bram');
});

test('map: add a marker and mark it done', async ({ page }) => {
  const errors = watchErrors(page);
  await freshApp(page);
  await go(page, 'map');
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.getByRole('button', { name: 'Add marker' }).click();
  const map = page.getByRole('application');
  await map.click({ position: { x: 300, y: 250 } });
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Herb patch');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Herb patch' })).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.locator('img.leaflet-image-layer')).toBeVisible();
  await page.getByRole('button', { name: 'Mark done' }).click();
  await expect(page.getByText('1/1 markers completed')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1/1 markers completed')).toBeVisible();
  expect(errors).toEqual([]);
});

test('farming: start, log loot and stop a session', async ({ page }) => {
  const errors = watchErrors(page);
  await freshApp(page);
  await go(page, 'farming');
  await page.getByLabel('Location').fill('Test field');
  await page.getByLabel('Kina now').fill('1000');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('Test field').first()).toBeVisible();
  await page.getByRole('button', { name: /^Stop/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Stop session' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Kina now').fill('5000');
  await dialog.getByRole('button', { name: 'Save session' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('table', { name: 'Past farming sessions' })).toContainText('Test field');
  expect(errors).toEqual([]);
});

test('settings: changes are validated and persist after a restart', async ({ page }) => {
  await freshApp(page);
  await go(page, 'settings/appearance');
  await page.getByRole('button', { name: /Custom accent/ }).click();
  const hex = page.getByLabel('Accent hex');
  await hex.fill('gold');
  await expect(page.getByRole('region', { name: 'Unsaved settings' })).toContainText('Accent colour must look like #D4AF37.');
  await expect(page.getByRole('region', { name: 'Unsaved settings' }).getByRole('button', { name: 'Save' })).toBeDisabled();
  await hex.fill('#3366FF');
  await page.getByRole('region', { name: 'Unsaved settings' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Accent hex')).toHaveValue('#3366FF');
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nx-accent').trim());
  expect(accent).not.toBe('#D4AF37');
});

test('quests: add a quest, tick its objectives and complete it', async ({ page }) => {
  const errors = watchErrors(page);
  await freshApp(page);
  await go(page, 'quests');
  await page.getByRole('button', { name: 'Add quest' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Find the lost Shugo');
  await dialog.getByRole('button', { name: /^Save/ }).click();
  await expect(dialog).toBeHidden();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: /Find the lost Shugo/ }).click();
  for (const step of ['Talk to the guard', 'Search the cave']) {
    await main.getByLabel('New objective').fill(step);
    await main.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(main.getByText(step)).toBeVisible();
  }
  await main.getByRole('checkbox', { name: 'Talk to the guard' }).click();
  await expect(main.getByRole('checkbox', { name: 'Talk to the guard' })).toBeChecked();
  await main.getByRole('checkbox', { name: 'Search the cave' }).click();
  await expect(main.getByRole('checkbox', { name: 'Search the cave' })).toBeChecked();
  await main.getByRole('button', { name: 'All objectives done: mark completed' }).click();
  await expect(main.getByLabel('Quest status')).toHaveValue('completed');
  await page.reload();
  // Completed quests are hidden by the default "Not completed" filter.
  await expect(main.getByRole('button', { name: /Find the lost Shugo/ })).toHaveCount(0);
  await page.getByLabel('Status', { exact: true }).selectOption('all');
  await expect(main.getByRole('button', { name: /Find the lost Shugo.*completed/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('pets: log attempts and see the observed rate, never a drop rate', async ({ page }) => {
  const errors = watchErrors(page);
  await freshApp(page);
  await go(page, 'pets');
  await page.getByRole('button', { name: 'Add pet' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Sample Kitten');
  await dialog.getByRole('button', { name: /^Save/ }).click();
  await expect(dialog).toBeHidden();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: /Sample Kitten/ }).first().click();
  await main.getByLabel('Attempts', { exact: true }).fill('40');
  await main.getByLabel('Minutes', { exact: true }).fill('20');
  await main.getByRole('button', { name: 'Log', exact: true }).click();
  await main.getByLabel('Attempts', { exact: true }).fill('10');
  await main.getByLabel('Got it').check();
  await main.getByRole('button', { name: 'Log', exact: true }).click();
  // 1 success in 50 logged attempts, labelled as the user's own observation.
  await expect(main).toContainText('1 in 50 logged');
  await expect(main).toContainText('2.00%');
  await expect(main).toContainText(/not the game.s drop rate/);
  await page.reload();
  await expect(page.getByRole('main')).toContainText('Sample Kitten');
  expect(errors).toEqual([]);
});
