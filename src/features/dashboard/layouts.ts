/** Dashboard layout model: pure functions, unit-tested in layouts.test.ts. */
import type { DashboardLayout } from '@/bindings/DashboardLayout';
import type { DashboardWidget } from '@/bindings/DashboardWidget';

export const WIDGET_IDS = [
  'resets', 'tasks', 'combat', 'characters', 'recentEncounters', 'quests', 'farming', 'bosses', 'dungeons',
  'collections', 'pets', 'economy', 'notifications', 'sources',
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

const w = (id: WidgetId, width = 1, height = 1, visible = true): DashboardWidget => ({ id, width, height, visible });

export const PRESETS: Record<string, DashboardWidget[]> = {
  Default: [
    w('resets'), w('tasks', 1, 2), w('combat'), w('characters'), w('recentEncounters', 1, 1), w('quests'), w('farming'), w('bosses'),
    w('dungeons'), w('collections'), w('pets'), w('economy', 1, 1, false), w('notifications', 1, 1, false), w('sources'),
  ],
  'Combat focus': [
    w('combat', 2, 1), w('resets'), w('recentEncounters', 2, 2), w('dungeons'), w('bosses'), w('tasks'), w('sources'),
    w('characters', 1, 1, false), w('quests', 1, 1, false), w('farming', 1, 1, false), w('collections', 1, 1, false), w('pets', 1, 1, false), w('economy', 1, 1, false), w('notifications', 1, 1, false),
  ],
  'Farming focus': [
    w('farming', 2, 1), w('resets'), w('economy', 1, 2), w('tasks'), w('pets'), w('collections'), w('bosses'),
    w('combat', 1, 1, false), w('characters', 1, 1, false), w('recentEncounters', 1, 1, false), w('quests', 1, 1, false), w('dungeons', 1, 1, false), w('notifications', 1, 1, false), w('sources', 1, 1, false),
  ],
  Minimal: [
    w('resets'), w('tasks', 1, 2), w('characters'),
    ...(['combat', 'recentEncounters', 'quests', 'farming', 'bosses', 'dungeons', 'collections', 'pets', 'economy', 'notifications', 'sources'] as WidgetId[]).map((id) => w(id, 1, 1, false)),
  ],
};

/**
 * Makes a stored layout safe to render: drops unknown widgets and
 * duplicates, clamps sizes, and appends widgets added in newer versions
 * (hidden, so an update never rearranges someone's dashboard).
 */
export function normalize(widgets: DashboardWidget[]): DashboardWidget[] {
  const seen = new Set<string>();
  const out: DashboardWidget[] = [];
  for (const x of widgets) {
    if (!(WIDGET_IDS as readonly string[]).includes(x.id) || seen.has(x.id)) continue;
    seen.add(x.id);
    out.push({ id: x.id, visible: !!x.visible, width: clamp(x.width), height: clamp(x.height) });
  }
  for (const id of WIDGET_IDS) if (!seen.has(id)) out.push(w(id, 1, 1, false));
  return out;
}

const clamp = (n: number) => Math.max(1, Math.min(3, Math.round(Number(n) || 1)));

export function activeLayout(layouts: DashboardLayout[], active: string): DashboardLayout {
  const found = layouts.find((l) => l.name === active) ?? layouts[0];
  if (found) return { name: found.name, widgets: normalize(found.widgets) };
  return { name: 'Default', widgets: normalize(PRESETS.Default) };
}

/** Moves a widget among the visible ones by `delta` places. */
export function move(widgets: DashboardWidget[], id: string, delta: number): DashboardWidget[] {
  const visible = widgets.filter((x) => x.visible);
  const i = visible.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= visible.length) return widgets;
  const target = visible[j].id;
  return moveTo(widgets, id, target);
}

/** Moves widget `id` to the position of widget `target` (drag and drop). */
export function moveTo(widgets: DashboardWidget[], id: string, target: string): DashboardWidget[] {
  if (id === target) return widgets;
  const from = widgets.findIndex((x) => x.id === id);
  const to = widgets.findIndex((x) => x.id === target);
  if (from < 0 || to < 0) return widgets;
  const next = [...widgets];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function resize(widgets: DashboardWidget[], id: string, dim: 'width' | 'height', delta: number): DashboardWidget[] {
  return widgets.map((x) => (x.id === id ? { ...x, [dim]: clamp(x[dim] + delta) } : x));
}

export function setVisible(widgets: DashboardWidget[], id: string, visible: boolean): DashboardWidget[] {
  return widgets.map((x) => (x.id === id ? { ...x, visible } : x));
}

/** Replaces (or adds) a named layout in the saved list. */
export function upsertLayout(layouts: DashboardLayout[], layout: DashboardLayout): DashboardLayout[] {
  const i = layouts.findIndex((l) => l.name === layout.name);
  if (i < 0) return [...layouts, layout];
  const next = [...layouts];
  next[i] = layout;
  return next;
}
