import { describe, expect, it } from 'vitest';
import { acceleratorFromEvent, findConflicts, normalizeAccelerator, prettyAccelerator } from './shortcuts';

const ev = (code: string, key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({ code, key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

describe('shortcut helpers', () => {
  it('builds accelerators from key events', () => {
    expect(acceleratorFromEvent(ev('KeyD', 'D', { ctrlKey: true, shiftKey: true }))).toBe('CommandOrControl+Shift+D');
    expect(acceleratorFromEvent(ev('F5', 'F5', { altKey: true }))).toBe('Alt+F5');
    expect(acceleratorFromEvent(ev('ArrowUp', 'ArrowUp', { ctrlKey: true }))).toBe('CommandOrControl+Up');
    expect(acceleratorFromEvent(ev('Numpad3', '3', { ctrlKey: true }))).toBe('CommandOrControl+num3');
  });
  it('needs a modifier and a non-modifier key', () => {
    expect(acceleratorFromEvent(ev('KeyD', 'D'))).toBeNull();
    expect(acceleratorFromEvent(ev('ShiftLeft', 'Shift', { shiftKey: true }))).toBeNull();
    expect(acceleratorFromEvent(ev('Backquote', '`', { ctrlKey: true }))).toBeNull();
  });
  it('treats equivalent spellings as the same accelerator', () => {
    expect(normalizeAccelerator('Ctrl+Shift+D')).toBe(normalizeAccelerator('shift+CommandOrControl+d'));
  });
  it('finds conflicts among enabled shortcuts only', () => {
    expect(findConflicts([
      { action: 'toggleDps', accelerator: 'Ctrl+Shift+D', enabled: true },
      { action: 'toggleMap', accelerator: 'CommandOrControl+Shift+D', enabled: true },
      { action: 'hideAll', accelerator: 'Ctrl+Shift+D', enabled: false },
    ])).toEqual(['toggleDps', 'toggleMap']);
  });
  it('prints accelerators for people', () => {
    expect(prettyAccelerator('CommandOrControl+Shift+D')).toBe('Ctrl + Shift + D');
  });
});
