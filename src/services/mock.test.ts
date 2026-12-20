/**
 * The browser-preview backend is what the e2e tests and `npm run dev` use, so
 * it must behave like the Rust commands for the cases the UI relies on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, mockInvoke, mockListen, mockReset } from './mock';

const call = <T = unknown>(cmd: string, args: Record<string, unknown> = {}) => mockInvoke(cmd, args) as Promise<T>;
type Row = Record<string, unknown> & { id: number };
const character = (name: string, server = 'Siel') => call<Row>('entity_save', { kind: 'characters', record: { name, className: 'Gladiator', level: 1, region: 'global', server, faction: '', notes: '', archived: false, sortOrder: 0, profileUrl: '', source: 'manual' } });

beforeEach(() => mockReset());

describe('preview backend', () => {
  it('saves, updates, lists and deletes records', async () => {
    const a = await character('Aria');
    await character('Bram');
    expect((await call<Row[]>('entity_list', { kind: 'characters' })).map((r) => r.name)).toEqual(['Bram', 'Aria']);
    await call('entity_save', { kind: 'characters', record: { ...a, level: 10 } });
    expect((await call<Row>('entity_get', { kind: 'characters', id: a.id })).level).toBe(10);
    await call('entity_delete', { kind: 'characters', id: a.id });
    await expect(call('entity_get', { kind: 'characters', id: a.id })).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('refuses empty names and negative numbers', async () => {
    await expect(character('  ')).rejects.toMatchObject({ kind: 'validation' });
    await expect(call('entity_save', { kind: 'pets', record: { name: 'Pet', attempts: -1 } })).rejects.toMatchObject({ kind: 'validation' });
  });

  it('saves many records atomically', async () => {
    await expect(call('entity_save_many', { kind: 'collections', records: [{ name: 'Good' }, { name: '' }] })).rejects.toMatchObject({ kind: 'validation' });
    expect(await call<Row[]>('entity_list', { kind: 'collections' })).toEqual([]);
    expect(await call<Row[]>('entity_save_many', { kind: 'collections', records: [{ name: 'A' }, { name: 'B' }] })).toHaveLength(2);
  });

  it('deletes child rows with their parent', async () => {
    const q = await call<Row>('entity_save', { kind: 'quests', record: { name: 'Quest' } });
    await call('entity_save', { kind: 'questObjectives', record: { questId: q.id, text: 'Step', done: false, sortOrder: 0 } });
    await call('entity_delete', { kind: 'quests', id: q.id });
    expect(await call<Row[]>('entity_list', { kind: 'questObjectives', filter: { parentId: q.id } })).toEqual([]);
  });

  it('deletes a character with its records but keeps its fights, like the database', async () => {
    const a = await character('Aria');
    await call('entity_save', { kind: 'quests', record: { name: 'Quest', characterId: a.id } });
    const fight = await call<Row>('entity_save', { kind: 'encounters', record: { name: 'Fight', characterId: a.id } });
    await call('entity_delete', { kind: 'characters', id: a.id });
    expect(await call<Row[]>('entity_list', { kind: 'quests' })).toEqual([]);
    expect((await call<Row>('entity_get', { kind: 'encounters', id: fight.id })).characterId).toBeNull();
  });

  it('shares server-wide task progress between characters on the same server only', async () => {
    const a = await character('Aria');
    const b = await character('Bram');
    const c = await character('Cael', 'Other');
    const duty = (await call<{ task: Row }[]>('tasks_board', { characterId: a.id })).find((r) => r.task.name === 'Duty Missions')!;
    const res = await call<{ count: number; done: boolean }>('tasks_set_count', { characterId: a.id, taskId: duty.task.id, count: 99 });
    expect(res).toMatchObject({ count: 5, done: true });
    const countFor = async (id: number) => (await call<{ task: Row; count: number; sharedWith: string[] }[]>('tasks_board', { characterId: id })).find((r) => r.task.id === duty.task.id)!;
    expect((await countFor(b.id)).count).toBe(5);
    expect((await countFor(b.id)).sharedWith).toEqual(['Aria']);
    expect((await countFor(c.id)).count).toBe(0);
  });

  it('resets only per-character tasks unless asked to include shared ones', async () => {
    const a = await character('Aria');
    const rows = await call<{ task: Row }[]>('tasks_board', { characterId: a.id });
    for (const r of rows) await call('tasks_set_count', { characterId: a.id, taskId: r.task.id, count: 1 });
    expect(await call('tasks_reset', { characterId: a.id, includeShared: false })).toBe(4);
    expect(await call('tasks_reset', { characterId: a.id, includeShared: true })).toBe(1);
    expect(await call('tasks_reset', { characterId: a.id, includeShared: true })).toBe(0);
  });

  it('needs a character for the task board', async () => {
    await expect(call('tasks_board', { characterId: 999 })).rejects.toMatchObject({ kind: 'validation' });
  });

  it('refuses demo combat when demo data is turned off', async () => {
    await call('settings_save', { settings: { ...defaultSettings(), demoMode: false } });
    await expect(call('combat_demo', { enabled: true })).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('runs demo combat, labels it and saves the fight', async () => {
    vi.useFakeTimers();
    try {
      const snaps: { summary: { totalDamage: number; actors: unknown[] }; demoRunning: boolean; provider: string; confidence: string }[] = [];
      const off = mockListen('combat://snapshot', (s) => snaps.push(s as never));
      await call('combat_demo', { enabled: true });
      await vi.advanceTimersByTimeAsync(3000);
      const last = snaps.at(-1)!;
      expect(last).toMatchObject({ demoRunning: true, provider: 'demo', confidence: 'simulated' });
      expect(last.summary.totalDamage).toBeGreaterThan(0);
      expect(last.summary.actors.length).toBe(4);
      // Rolling and peak DPS are measured from the hits, never scaled from the average.
      const sum = (last as unknown as { summary: { partyDps: number; partyPeakDps: number; partyRollingDps: number; timeline: unknown[] } }).summary;
      expect(sum.partyPeakDps).toBeGreaterThanOrEqual(sum.partyRollingDps * 0.99);
      expect(sum.partyPeakDps).not.toBeCloseTo(sum.partyDps * 1.3, 5);
      expect(sum.timeline.length).toBeGreaterThanOrEqual(3);
      const id = await call<number>('combat_stop', {});
      await call('combat_demo', { enabled: false });
      off();
      const enc = await call<{ encounter: Row }>('encounter_detail', { id });
      expect(enc.encounter).toMatchObject({ provider: 'demo', confidence: 'simulated' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('validates settings and broadcasts changes', async () => {
    const seen = vi.fn();
    const off = mockListen('settings://changed', seen);
    await expect(call('settings_save', { settings: { ...defaultSettings(), theme: { ...defaultSettings().theme, accent: 'gold' } } })).rejects.toMatchObject({ kind: 'validation' });
    await call('settings_save', { settings: { ...defaultSettings(), language: 'en', onboarded: true } });
    off();
    expect(seen).toHaveBeenCalledTimes(1);
    expect((await call<{ onboarded: boolean }>('settings_get')).onboarded).toBe(true);
  });

  it('reports desktop-only features as unavailable', async () => {
    await expect(call('overlay_toggle', { kind: 'dps' })).rejects.toMatchObject({ kind: 'unavailable' });
  });
});

describe('preview reset periods', () => {
  it('keeps the same period key within a period', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-06-10T12:00:00.123Z') });
    try {
      const a = await call<{ dailyKey: string; weeklyKey: string; dailyNext: string }>('reset_state');
      vi.setSystemTime(Date.parse('2026-06-10T15:30:45.987Z'));
      const b = await call<{ dailyKey: string; weeklyKey: string }>('reset_state');
      expect(b.dailyKey).toBe(a.dailyKey);
      expect(b.weeklyKey).toBe(a.weeklyKey);
      expect(a.dailyNext).toBe('2026-06-11T07:00:00.000Z');
      // 2026-06-10 is a Wednesday (weekly day 3) after 07:00 UTC.
      expect(a.weeklyKey).toBe('w:2026-06-10T07:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });
  it('follows a time zone with daylight saving', async () => {
    await call('settings_save', { settings: { ...defaultSettings(), reset: { dailyTime: '05:00', weeklyDay: 1, timeZone: 'Europe/Berlin', confirmed: false } } });
    vi.useFakeTimers({ now: Date.parse('2026-07-01T12:00:00Z') });
    try {
      expect((await call<{ dailyNext: string }>('reset_state')).dailyNext).toBe('2026-07-02T03:00:00.000Z');
      vi.setSystemTime(Date.parse('2026-01-15T12:00:00Z'));
      expect((await call<{ dailyNext: string }>('reset_state')).dailyNext).toBe('2026-01-16T04:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });
});
