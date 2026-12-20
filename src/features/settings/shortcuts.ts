/** Helpers for editing global shortcuts (Tauri accelerator strings). */
import type { ShortcutBinding } from '@/bindings/ShortcutBinding';

const MOD_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

/** Builds "CommandOrControl+Shift+D" from a key event; needs a modifier and a normal key. */
export function acceleratorFromEvent(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | null {
  if (MOD_KEYS.has(e.key)) return null;
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (!mods.length) return null;
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(e.code)) key = e.code;
  else if (/^Numpad\d$/.test(e.code)) key = e.code.replace('Numpad', 'num');
  else if (['Space', 'Tab', 'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) key = e.code.replace('Arrow', '');
  return key ? [...mods, key].join('+') : null;
}

export function normalizeAccelerator(a: string): string {
  return a
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .map((p) => (['ctrl', 'control', 'cmd', 'command', 'commandorcontrol', 'cmdorctrl', 'super'].includes(p) ? 'mod' : p === 'option' ? 'alt' : p))
    .sort()
    .join('+');
}

/** Actions whose enabled accelerator is the same as another enabled one. */
export function findConflicts(list: ShortcutBinding[]): string[] {
  const seen = new Map<string, string[]>();
  for (const b of list) {
    if (!b.enabled) continue;
    const k = normalizeAccelerator(b.accelerator);
    seen.set(k, [...(seen.get(k) ?? []), b.action]);
  }
  return [...seen.values()].filter((v) => v.length > 1).flat();
}

export function prettyAccelerator(a: string): string {
  return a.replace('CommandOrControl', 'Ctrl').split('+').join(' + ');
}
