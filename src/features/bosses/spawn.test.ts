import { describe, expect, it } from 'vitest';
import type { Boss } from '@/bindings/Boss';
import { nextSpawn, observedInterval } from './spawn';

const boss = (over: Partial<Boss> = {}): Boss => ({ name: 'Test boss', kind: 'world', region: '', location: '', requirements: '', respawnMinutes: 60, scheduleNote: '', lootNotes: '', reliability: 'personal', favourite: false, notify: false, source: 'manual', ...over });
const obs = (kind: string, observedAt: string) => ({ bossId: 1, kind, observedAt, notes: '', source: 'manual' });

describe('boss spawn estimates', () => {
  it('is last defeat plus the interval the user entered, and estimated unless official', () => {
    const e = nextSpawn(boss(), [obs('defeat', '2026-01-01T10:00:00Z'), obs('defeat', '2026-01-01T12:00:00Z')])!;
    expect(new Date(e.at).toISOString()).toBe('2026-01-01T13:00:00.000Z');
    expect(e.confirmed).toBe(false);
    expect(nextSpawn(boss({ reliability: 'official' }), [obs('defeat', '2026-01-01T12:00:00Z')])!.confirmed).toBe(true);
  });
  it('gives no estimate without an interval or a defeat', () => {
    expect(nextSpawn(boss({ respawnMinutes: null }), [obs('defeat', '2026-01-01T12:00:00Z')])).toBeNull();
    expect(nextSpawn(boss(), [obs('spawn', '2026-01-01T12:00:00Z')])).toBeNull();
  });
  it('knows a boss is up when a spawn was seen after the last defeat', () => {
    expect(nextSpawn(boss(), [obs('defeat', '2026-01-01T12:00:00Z'), obs('spawn', '2026-01-01T13:02:00Z')])!.seenUp).toBe(true);
  });
  it('averages the gaps between observed spawns', () => {
    expect(observedInterval([obs('spawn', '2026-01-01T10:00:00Z'), obs('spawn', '2026-01-01T12:00:00Z'), obs('spawn', '2026-01-01T11:00:00Z')])).toEqual({ minutes: 60, samples: 2 });
    expect(observedInterval([obs('spawn', '2026-01-01T10:00:00Z')])).toBeNull();
  });
});
