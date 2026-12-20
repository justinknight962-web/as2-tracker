/**
 * Pure calculations shown in the UI. Every formula is documented in
 * docs/DATABASE.md ("Derived values"). No game formulas or drop rates are
 * assumed: estimates come only from numbers the user entered.
 */
import type { FarmingSession } from '@/bindings/FarmingSession';
import type { FarmingLoot } from '@/bindings/FarmingLoot';
import type { FarmingExpense } from '@/bindings/FarmingExpense';

const HOUR = 3_600_000;
const t = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

export interface FarmingStats {
  durationMs: number;
  activeMs: number;
  /** Kina balance change (end - start). Includes anything bought or sold during the session. */
  directKina: number;
  /** Direct Kina + loot sold later (realised). */
  grossKina: number;
  expenses: number;
  netKina: number;
  /** Net profit per active hour. Null until at least one active minute. */
  kinaPerHour: number | null;
  itemsPerHour: number | null;
  expPerHour: number | null;
  /** Estimated value of loot not sold yet. Never added to profit. */
  unsoldValue: number;
  itemCount: number;
  running: boolean;
  paused: boolean;
}

export function farmingStats(s: FarmingSession, loot: FarmingLoot[], expenses: FarmingExpense[], now = Date.now()): FarmingStats {
  const start = t(s.startedAt);
  const end = s.endedAt ? t(s.endedAt) : now;
  const durationMs = Math.max(0, end - start);
  const pausedNow = s.pausedSince && !s.endedAt ? Math.max(0, now - t(s.pausedSince)) : 0;
  const activeMs = Math.max(0, durationMs - s.pausedMs - pausedNow);
  const directKina = s.kinaEnd == null ? 0 : s.kinaEnd - s.kinaStart;
  const grossKina = directKina + s.itemSales;
  const exp = expenses.reduce((a, e) => a + e.amount, 0);
  const netKina = grossKina - exp;
  const hours = activeMs / HOUR;
  const itemCount = loot.reduce((a, l) => a + l.quantity, 0);
  const perHour = (v: number) => (activeMs >= 60_000 ? v / hours : null);
  return {
    durationMs, activeMs, directKina, grossKina, expenses: exp, netKina,
    kinaPerHour: perHour(netKina), itemsPerHour: perHour(itemCount), expPerHour: perHour(s.expGained),
    unsoldValue: s.unsoldValue + loot.filter((l) => !l.sold).reduce((a, l) => a + l.quantity * l.unitValue, 0),
    itemCount, running: !s.endedAt, paused: !!s.pausedSince && !s.endedAt,
  };
}

/** Time to reach a Kina goal at the current rate, or null if it cannot be estimated. */
export function goalEta(goal: number | null | undefined, net: number, kinaPerHour: number | null): { remaining: number; hours: number | null; reached: boolean } | null {
  if (goal == null || goal <= 0) return null;
  const remaining = Math.max(0, goal - net);
  if (remaining === 0) return { remaining, hours: 0, reached: true };
  return { remaining, hours: kinaPerHour && kinaPerHour > 0 ? remaining / kinaPerHour : null, reached: false };
}

export interface PetPlan {
  totalRequired: number;
  completed: number;
  remaining: number;
  attemptsPerMinute: number | null;
  etaMinutes: number | null;
  progress: number;
}

/** "200 pets x 100 attempts each": total, remaining and time left at the observed pace. */
export function petPlan(pets: number, attemptsPerPet: number, completed: number, minutesSpent: number): PetPlan {
  const total = Math.max(0, Math.floor(pets)) * Math.max(0, Math.floor(attemptsPerPet));
  const done = Math.max(0, Math.floor(completed));
  const remaining = Math.max(0, total - done);
  const rate = minutesSpent > 0 && done > 0 ? done / minutesSpent : null;
  return {
    totalRequired: total, completed: done, remaining, attemptsPerMinute: rate,
    etaMinutes: rate ? remaining / rate : null,
    progress: total > 0 ? Math.min(1, done / total) : 0,
  };
}

/** Observed success rate from the user's own attempt log, with sample size. Labelled "estimate" in the UI. */
export function observedRate(log: { attempts: number; success: boolean }[]): { attempts: number; successes: number; rate: number | null } {
  const attempts = log.reduce((a, l) => a + l.attempts, 0);
  const successes = log.filter((l) => l.success).length;
  return { attempts, successes, rate: attempts > 0 && successes > 0 ? successes / attempts : null };
}

export function progress(done: number, total: number) {
  return { done, total, remaining: Math.max(0, total - done), pct: total > 0 ? done / total : 0 };
}

export function groupProgress<T>(items: T[], key: (i: T) => string, isDone: (i: T) => boolean) {
  const m = new Map<string, { done: number; total: number }>();
  for (const i of items) {
    const k = key(i) || 'Unassigned';
    const cur = m.get(k) ?? { done: 0, total: 0 };
    cur.total += 1;
    if (isDone(i)) cur.done += 1;
    m.set(k, cur);
  }
  return [...m.entries()].map(([group, v]) => ({ group, ...progress(v.done, v.total) })).sort((a, b) => a.group.localeCompare(b.group));
}

export interface TxLike { kind: string; quantity: number; unitPrice: number; fee: number }

/** Totals of a transaction ledger. Profit = sales - purchases - fees + income - expenses. */
export function ledger(txs: TxLike[]) {
  let purchases = 0, sales = 0, fees = 0, income = 0, expenses = 0;
  for (const x of txs) {
    const gross = x.quantity * x.unitPrice;
    fees += x.fee;
    if (x.kind === 'buy') purchases += gross;
    else if (x.kind === 'sell') sales += gross;
    else if (x.kind === 'income') income += gross;
    else if (x.kind === 'expense') expenses += gross;
  }
  const net = sales - purchases - fees + income - expenses;
  return { purchases, sales, fees, income, expenses, net, margin: sales > 0 ? (sales - purchases - fees) / sales : null };
}

/** Crafting check: value of the output minus materials and the selling fee. */
export function craftingProfit(outputQty: number, outputPrice: number, feePercent: number, materials: { qty: number; price: number }[]) {
  const revenue = outputQty * outputPrice;
  const fee = Math.round((revenue * feePercent) / 100);
  const cost = materials.reduce((a, m) => a + m.qty * m.price, 0);
  const profit = revenue - fee - cost;
  return { revenue, fee, cost, profit, margin: revenue > 0 ? profit / revenue : null };
}

/** Change between two encounters, as measured values only (no causal claims). */
export function delta(a: number, b: number) {
  const diff = b - a;
  return { diff, pct: a !== 0 ? diff / Math.abs(a) : null, direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'same' } as const;
}
