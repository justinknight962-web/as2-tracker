import { expect, type Page } from '@playwright/test';

/** Collects page errors so each test can assert there were none. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

/**
 * Starts from a fresh preview backend with one character, skipping the
 * onboarding screens (onboarding has its own test).
 */
export async function freshApp(page: Page, opts: { characters?: string[]; demoMode?: boolean } = {}) {
  await page.goto('/');
  await page.evaluate(async ({ characters, demoMode }) => {
    // Same module instance the app uses (served by the Vite dev server).
    const url = '/src/services/mock.ts';
    const m = (await import(/* @vite-ignore */ url)) as typeof import('../src/services/mock');
    m.mockReset();
    let active: number | null = null;
    for (const name of characters) {
      const c = (await m.mockInvoke('entity_save', { kind: 'characters', record: { name, className: 'Gladiator', level: 45, region: 'global', server: 'Siel', faction: '', notes: '', archived: false, sortOrder: 0, profileUrl: '', source: 'manual' } })) as { id: number };
      active ??= c.id;
    }
    await m.mockInvoke('settings_save', { settings: { ...m.defaultSettings(), onboarded: true, activeCharacterId: active, demoMode } });
  }, { characters: opts.characters ?? ['Aria'], demoMode: opts.demoMode ?? true });
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

export async function go(page: Page, hash: string) {
  await page.goto(`/#/${hash}`);
}

/** The name shown for the active character in the top bar. */
export function activeCharacter(page: Page) {
  return page.getByLabel('Active character').locator('option:checked');
}
