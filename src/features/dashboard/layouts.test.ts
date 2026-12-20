import { describe, expect, it } from 'vitest';
import { activeLayout, move, moveTo, normalize, PRESETS, resize, setVisible, upsertLayout, WIDGET_IDS } from './layouts';

const ids = (w: { id: string }[]) => w.map((x) => x.id);

describe('dashboard layouts', () => {
  it('every preset lists every widget exactly once', () => {
    for (const [name, widgets] of Object.entries(PRESETS)) {
      expect(new Set(ids(widgets)), name).toEqual(new Set(WIDGET_IDS));
      expect(widgets.length, name).toBe(WIDGET_IDS.length);
    }
  });

  it('normalize drops unknown and duplicate widgets, clamps sizes and appends new ones hidden', () => {
    const n = normalize([
      { id: 'tasks', visible: true, width: 9, height: 0 },
      { id: 'ghost', visible: true, width: 1, height: 1 },
      { id: 'tasks', visible: false, width: 1, height: 1 },
    ]);
    expect(n[0]).toEqual({ id: 'tasks', visible: true, width: 3, height: 1 });
    expect(n).toHaveLength(WIDGET_IDS.length);
    expect(n.slice(1).every((w) => !w.visible)).toBe(true);
  });

  it('activeLayout falls back to the first saved layout, then to the default preset', () => {
    expect(activeLayout([], 'x').name).toBe('Default');
    expect(activeLayout([{ name: 'Mine', widgets: [] }], 'Missing').name).toBe('Mine');
  });

  it('moves among visible widgets only', () => {
    const w = normalize([
      { id: 'resets', visible: true, width: 1, height: 1 },
      { id: 'pets', visible: false, width: 1, height: 1 },
      { id: 'tasks', visible: true, width: 1, height: 1 },
    ]);
    expect(ids(move(w, 'tasks', -1)).slice(0, 3)).toEqual(['tasks', 'resets', 'pets']);
    expect(move(w, 'resets', -1)).toBe(w);
    expect(ids(moveTo(w, 'resets', 'tasks')).slice(0, 3)).toEqual(['pets', 'tasks', 'resets']);
  });

  it('resizes within 1-3 and toggles visibility', () => {
    const w = normalize(PRESETS.Default);
    expect(resize(w, 'tasks', 'width', 5).find((x) => x.id === 'tasks')!.width).toBe(3);
    expect(resize(w, 'tasks', 'height', -5).find((x) => x.id === 'tasks')!.height).toBe(1);
    expect(setVisible(w, 'economy', true).find((x) => x.id === 'economy')!.visible).toBe(true);
  });

  it('upserts a layout by name', () => {
    const a = upsertLayout([], { name: 'A', widgets: [] });
    const b = upsertLayout(a, { name: 'A', widgets: PRESETS.Minimal });
    expect(b).toHaveLength(1);
    expect(b[0].widgets).toBe(PRESETS.Minimal);
  });
});
