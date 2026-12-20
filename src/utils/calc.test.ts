import { describe, expect, it } from 'vitest';
import type { FarmingSession } from '@/bindings/FarmingSession';
import { craftingProfit, delta, farmingStats, goalEta, groupProgress, ledger, observedRate, petPlan, progress } from './calc';

const session = (over: Partial<FarmingSession> = {}): FarmingSession => ({
  characterId: 1, location: 'Test field', activity: 'gathering', startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T02:00:00Z',
  pausedMs: 0, pausedSince: null, kinaStart: 1000, kinaEnd: 21000, itemSales: 5000, unsoldValue: 0, expGained: 400, goalKina: null,
  notes: '', source: 'manual', ...over,
});

describe('farmingStats', () => {
  it('computes net profit per active hour from the numbers entered', () => {
    const s = farmingStats(session(), [{ sessionId: 1, itemName: 'Ore', quantity: 10, unitValue: 50, sold: false, source: 'manual' }], [{ sessionId: 1, category: 'repair', amount: 1000, notes: '', source: 'manual' }]);
    expect(s.durationMs).toBe(2 * 3_600_000);
    expect(s.directKina).toBe(20000);
    expect(s.grossKina).toBe(25000);
    expect(s.netKina).toBe(24000);
    expect(s.kinaPerHour).toBe(12000);
    expect(s.itemsPerHour).toBe(5);
    expect(s.expPerHour).toBe(200);
    expect(s.unsoldValue).toBe(500);
    expect(s.running).toBe(false);
  });

  it('excludes paused time, including a pause still in progress', () => {
    const now = Date.parse('2026-01-01T03:00:00Z');
    const s = farmingStats(session({ endedAt: null, pausedMs: 30 * 60_000, pausedSince: '2026-01-01T02:30:00Z', kinaEnd: null }), [], [], now);
    expect(s.activeMs).toBe(2 * 3_600_000);
    expect(s.paused).toBe(true);
    expect(s.directKina).toBe(0);
  });

  it('gives no hourly rate before one active minute', () => {
    const s = farmingStats(session({ endedAt: '2026-01-01T00:00:30Z' }), [], []);
    expect(s.kinaPerHour).toBeNull();
  });
});

describe('goalEta', () => {
  it('returns null without a goal and reached when met', () => {
    expect(goalEta(null, 10, 5)).toBeNull();
    expect(goalEta(100, 150, 5)).toEqual({ remaining: 0, hours: 0, reached: true });
  });
  it('estimates hours only with a positive rate', () => {
    expect(goalEta(100, 40, 30)).toEqual({ remaining: 60, hours: 2, reached: false });
    expect(goalEta(100, 40, 0)?.hours).toBeNull();
  });
});

describe('petPlan and observedRate', () => {
  it('works out the remaining attempts and time at the observed pace', () => {
    const p = petPlan(200, 100, 5000, 250);
    expect(p.totalRequired).toBe(20000);
    expect(p.remaining).toBe(15000);
    expect(p.attemptsPerMinute).toBe(20);
    expect(p.etaMinutes).toBe(750);
    expect(p.progress).toBe(0.25);
  });
  it('has no pace without data', () => {
    expect(petPlan(1, 10, 0, 0).etaMinutes).toBeNull();
  });
  it('reports the observed rate with its sample size and no rate without a success', () => {
    expect(observedRate([{ attempts: 40, success: false }, { attempts: 60, success: true }])).toEqual({ attempts: 100, successes: 1, rate: 0.01 });
    expect(observedRate([{ attempts: 40, success: false }]).rate).toBeNull();
  });
});

describe('progress helpers', () => {
  it('handles an empty total', () => {
    expect(progress(0, 0).pct).toBe(0);
    expect(progress(3, 4)).toEqual({ done: 3, total: 4, remaining: 1, pct: 0.75 });
  });
  it('groups and sorts, with an Unassigned bucket', () => {
    const g = groupProgress([{ r: 'B', d: true }, { r: '', d: false }, { r: 'B', d: false }], (x) => x.r, (x) => x.d);
    expect(g.map((x) => [x.group, x.done, x.total])).toEqual([['B', 1, 2], ['Unassigned', 0, 1]]);
  });
});

describe('economy', () => {
  it('totals a ledger', () => {
    const l = ledger([
      { kind: 'buy', quantity: 10, unitPrice: 100, fee: 0 },
      { kind: 'sell', quantity: 10, unitPrice: 150, fee: 75 },
      { kind: 'income', quantity: 1, unitPrice: 200, fee: 0 },
      { kind: 'expense', quantity: 1, unitPrice: 50, fee: 0 },
    ]);
    expect(l).toMatchObject({ purchases: 1000, sales: 1500, fees: 75, income: 200, expenses: 50, net: 575 });
    expect(l.margin).toBeCloseTo(425 / 1500);
    expect(ledger([]).margin).toBeNull();
  });
  it('computes crafting profit after the fee', () => {
    expect(craftingProfit(2, 1000, 5, [{ qty: 3, price: 200 }, { qty: 1, price: 300 }])).toEqual({ revenue: 2000, fee: 100, cost: 900, profit: 1000, margin: 0.5 });
  });
  it('describes the change between two values', () => {
    expect(delta(100, 150)).toEqual({ diff: 50, pct: 0.5, direction: 'up' });
    expect(delta(0, 5).pct).toBeNull();
    expect(delta(5, 5).direction).toBe('same');
  });
});
