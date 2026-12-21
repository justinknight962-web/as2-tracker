/**
 * Browser preview backend. Used only when the UI runs outside the desktop
 * app (vite dev server, Playwright tests). It keeps data in localStorage and
 * implements a simplified subset of the Rust commands. The app shows a
 * "Browser preview" banner whenever this is active. Real calculations
 * (combat engine, resets) live in Rust and are tested there.
 */
import type { AppSettings } from '@/bindings/AppSettings';
import type { LiveSnapshot } from '@/bindings/LiveSnapshot';
import type { EncounterSummary } from '@/bindings/EncounterSummary';
import type { ActorStats } from '@/bindings/ActorStats';
import type { OverlayWidget } from '@/bindings/OverlayWidget';

type Row = Record<string, unknown> & { id: number };
interface Store {
  seq: number;
  tables: Record<string, Row[]>;
  settings: AppSettings;
  progress: Record<string, number>;
  notifications: Row[];
  overlays: Record<string, OverlayWidget[]>;
  profiles: { id: number; name: string; builtin: boolean }[];
  summaries: Record<number, EncounterSummary>;
}

const KEY = 'as2-tracker-preview-v1';
const listeners = new Map<string, Set<(p: unknown) => void>>();
const OVERLAY_KINDS = ['dps', 'quests', 'farming', 'bosses', 'daily', 'dungeons', 'personal', 'collections'];

export function defaultSettings(): AppSettings {
  return {
    onboarded: false, language: 'en', region: 'global', server: '', serverTimeZone: 'UTC', displayTimeZone: 'system',
    dateFormat: 'locale', numberFormat: 'locale',
    theme: { preset: 'nexus', accent: '#D4AF37', fontScale: 1, reducedMotion: false, colorblindCharts: false, compact: false },
    reset: { dailyTime: '07:00', weeklyDay: 3, timeZone: 'UTC', confirmed: false },
    notifications: { desktop: true, sound: false, doNotDisturb: false, dailyReset: true, weeklyReset: true, resetLeadMinutes: 30, bosses: true, bossLeadMinutes: 5, farmingGoals: true, collections: true, dungeons: true, updates: false },
    shortcuts: [
      ['toggleDps', 'CommandOrControl+Shift+D'], ['toggleQuests', 'CommandOrControl+Shift+Q'], ['toggleFarming', 'CommandOrControl+Shift+F'],
      ['toggleMap', 'CommandOrControl+Shift+M'], ['toggleEdit', 'CommandOrControl+Shift+O'], ['resetCombat', 'CommandOrControl+Shift+R'], ['hideAll', 'CommandOrControl+Shift+H'],
    ].map(([action, accelerator]) => ({ action, accelerator, enabled: true })),
    shortcutsEnabled: true, performanceMode: 'balanced',
    combat: { idleTimeoutS: 10, rollingWindowS: 5, peakWindowS: 5, activeGapS: 5, autoSave: true, retentionDays: 0 },
    activeCharacterId: null, demoMode: true, autoBackup: true, backupsToKeep: 7, activeOverlayProfile: 'PvE', closeToTray: false,
    dashboards: [], activeDashboard: 'Default',
  };
}

const now = () => new Date().toISOString();
const base = <T extends Record<string, unknown>>(r: T) => ({ ...r, createdAt: now(), updatedAt: now() });

function seed(): Store {
  let seq = 0;
  const id = () => ++seq;
  const task = (name: string, category: string, period: string, target: number, scope: string, sort: number, notes = '') =>
    base({ id: id(), name, category, period, intervalDays: 1, targetCount: target, scope, priority: 2, estMinutes: 15, enabled: true, sortOrder: sort, verification: 'community', notes, source: 'manual' }) as Row;
  return {
    seq: 0,
    tables: {
      dailyTasks: [
        task('Duty Missions', 'daily_quest', 'daily', 5, 'server', 10, 'Fan guides say these are shared by every character on the same server.'),
        task('Nightmare', 'dungeon', 'daily', 2, 'character', 20),
        task('Shugo Festival', 'event', 'daily', 3, 'character', 30),
        task('Daily Dungeon', 'dungeon', 'weekly', 7, 'character', 40, 'Sources disagree (7 or 14 a week). Edit to match your game.'),
        task('Ascension Trial', 'dungeon', 'weekly', 3, 'character', 50),
      ],
      mapRegions: [base({ id: id(), name: 'Demo grid', imageFile: null, width: 1000, height: 1000, gameXMin: null, gameXMax: null, gameYMin: null, gameYMax: null, notes: 'A blank grid for trying the map.', source: 'demo' }) as Row],
    },
    settings: defaultSettings(),
    progress: {},
    notifications: [],
    overlays: {},
    profiles: ['PvE', 'Dungeon', 'Boss farming', 'Questing', 'Resource farming', 'Minimal', 'Custom'].map((name, i) => ({ id: i + 1, name, builtin: true })),
    summaries: {},
  } as Store;
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch { /* fall through to a fresh store */ }
  const s = seed();
  s.seq = 100;
  return s;
}

let db: Store = load();
const persist = () => localStorage.setItem(KEY, JSON.stringify(db));

export function mockReset() {
  db = seed();
  db.seq = 100;
  persist();
}

export function mockListen(event: string, cb: (p: unknown) => void): () => void {
  if (!listeners.has(event)) listeners.set(event, new Set());
  // Wrap so registering the same function twice gives two independent handles
  // (React StrictMode mounts effects twice).
  const handle = (p: unknown) => cb(p);
  listeners.get(event)!.add(handle);
  return () => listeners.get(event)?.delete(handle);
}
function emit(event: string, payload: unknown) {
  listeners.get(event)?.forEach((cb) => cb(payload));
}

const fail = (kind: string, message: string) => { throw { kind, message }; };

const PARENT: Record<string, string> = {
  questObjectives: 'questId', mapMarkers: 'regionId', petAttempts: 'petId', collectionItems: 'collectionId', bossObservations: 'bossId',
  dungeonRuns: 'dungeonId', farmingLoot: 'sessionId', farmingExpenses: 'sessionId', marketPrices: 'itemId', transactions: 'itemId',
  buildItems: 'buildId', characterStats: 'characterId',
};
const CHILDREN: Record<string, string[]> = {
  quests: ['questObjectives'], mapRegions: ['mapMarkers'], pets: ['petAttempts'], collections: ['collectionItems'], bosses: ['bossObservations'],
  dungeons: ['dungeonRuns'], farmingSessions: ['farmingLoot', 'farmingExpenses'], marketItems: ['marketPrices'], builds: ['buildItems'],
};
const NAME_FIELD: Record<string, string> = { questObjectives: 'text', farmingLoot: 'itemName', buildItems: 'slot', characterStats: 'stat' };

function table(kind: string): Row[] {
  return (db.tables[kind] ??= []);
}

function list(kind: string, f: { parentId?: number; characterId?: number; includeShared?: boolean; limit?: number }) {
  let rows = [...table(kind)];
  if (f.parentId != null) rows = rows.filter((r) => r[PARENT[kind]] === f.parentId);
  if (f.characterId != null && kind !== 'characters' && rows.some((r) => 'characterId' in r)) {
    rows = rows.filter((r) => r.characterId === f.characterId || (f.includeShared && r.characterId == null));
  }
  const by = kind === 'dailyTasks' ? 'sortOrder' : null;
  rows.sort((a, b) => (by ? Number(a[by]) - Number(b[by]) : b.id - a.id));
  return f.limit ? rows.slice(0, f.limit) : rows;
}

function save(kind: string, rec: Record<string, unknown>, write = true) {
  const nameField = NAME_FIELD[kind] ?? (kind === 'encounters' || 'name' in rec ? 'name' : null);
  if (nameField && typeof rec[nameField] === 'string' && !(rec[nameField] as string).trim()) fail('validation', 'Name cannot be empty.');
  for (const [k, v] of Object.entries(rec)) if (typeof v === 'number' && v < 0 && !['x', 'y', 'kinaEnd'].includes(k)) fail('validation', `${k} cannot be negative.`);
  const t = table(kind);
  if (rec.id != null) {
    const i = t.findIndex((r) => r.id === rec.id);
    if (i < 0) fail('not_found', `${kind} #${rec.id}`);
    t[i] = { ...t[i], ...rec, id: t[i].id, updatedAt: now() } as Row;
    if (write) persist();
    return t[i];
  }
  const row = { ...rec, id: ++db.seq, createdAt: now(), updatedAt: now() } as Row;
  t.push(row);
  if (write) persist();
  return row;
}

// Mirrors the foreign keys in 0001_initial.sql for characters.
const CHARACTER_CASCADE = ['characterStats', 'builds', 'quests', 'dungeonRuns', 'farmingSessions', 'transactions'];

function remove(kind: string, id: number) {
  if (kind === 'characters') {
    for (const k of CHARACTER_CASCADE) for (const r of table(k).filter((x) => x.characterId === id)) remove(k, r.id);
    for (const e of table('encounters')) if (e.characterId === id) e.characterId = null;
  }
  db.tables[kind] = table(kind).filter((r) => r.id !== id);
  for (const child of CHILDREN[kind] ?? []) db.tables[child] = table(child).filter((r) => r[PARENT[child]] !== id);
  persist();
}

// ---- Resets (simplified: correct for fixed-offset zones; Rust handles DST exactly) ----

function offsetMs(tz: string, at: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  // Whole minutes: `at` has milliseconds the formatted parts do not, which
  // would otherwise leak into the reset time and change the period key.
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at) / 60_000) * 60_000;
}

function resetState() {
  const s = db.settings.reset;
  const [h, m] = s.dailyTime.split(':').map(Number);
  const t = Date.now();
  const off = offsetMs(s.timeZone, t);
  const local = new Date(t + off);
  let daily = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m) - off;
  if (daily > t) daily -= 86_400_000;
  let weekly = daily;
  const dow = (d: number) => ((new Date(d + off).getUTCDay() + 6) % 7) + 1;
  while (dow(weekly) !== s.weeklyDay) weekly -= 86_400_000;
  const iso = (x: number) => new Date(x).toISOString();
  return {
    now: iso(t), dailyStart: iso(daily), dailyNext: iso(daily + 86_400_000), weeklyStart: iso(weekly), weeklyNext: iso(weekly + 7 * 86_400_000),
    dailyKey: `d:${iso(daily)}`, weeklyKey: `w:${iso(weekly)}`, confirmed: s.confirmed, scheduleTimeZone: s.timeZone,
  };
}

function board(characterId: number) {
  const ch = table('characters').find((c) => c.id === characterId);
  if (!ch) fail('validation', 'Pick or create a character first.');
  const st = resetState();
  return list('dailyTasks', {}).filter((t) => t.enabled).map((t) => {
    const scope = t.scope === 'account' ? 'account' : t.scope === 'server' && ch!.server ? `srv:${String(ch!.region).toLowerCase()}|${String(ch!.server).toLowerCase()}` : `char:${characterId}`;
    const period = t.period === 'weekly' ? st.weeklyKey : t.period === 'once' ? 'once' : st.dailyKey;
    const count = db.progress[`${t.id}|${scope}|${period}`] ?? 0;
    const sharedWith = t.scope === 'character' ? [] : table('characters').filter((c) => c.id !== characterId && !c.archived && c.server === ch!.server && c.region === ch!.region && t.scope === 'server').map((c) => String(c.name));
    return { task: t, scopeKey: scope, periodKey: period, count, done: count >= Number(t.targetCount), sharedWith };
  });
}

// ---- Demo combat (a simple stand-in for the Rust engine) ----

let demo: ReturnType<typeof setInterval> | null = null;
/** `log` keeps every demo hit as [time ms, actor id, damage] so rolling and peak DPS are measured, not guessed. */
let fight: { start: number; actors: Record<string, ActorStats>; hits: number; crits: number; log: [number, string, number][] } | null = null;
const DEMO_ACTORS = [['demo-you', 'Demo Daeva (you)', 1400], ['demo-ally-a', 'Demo Ally A', 1100], ['demo-ally-b', 'Demo Ally B', 1250], ['demo-ally-c', 'Demo Ally C', 500]] as const;

function emptySummary(): EncounterSummary {
  return { state: 'idle', eventCount: 0, duplicates: 0, rejected: 0, ignored: 0, startMs: null, endMs: null, durationMs: 0, pausedMs: 0, totalDamage: 0, totalHealing: 0, effectiveHealing: 0, overhealing: 0, partyDps: 0, partyRollingDps: 0, partyPeakDps: 0, critRate: 0, actors: [], skills: [], targets: [], timeline: [], bursts: [], personalId: null, timelineBucketS: 1 };
}

/** Damage in the last `windowMs` before `end`, per second (same definition as the Rust engine). */
function rollingDps(hits: [number, number][], end: number, windowMs: number, start: number) {
  const sum = hits.filter(([t]) => t > end - windowMs && t <= end).reduce((a, [, d]) => a + d, 0);
  return sum / (Math.max(1, Math.min(windowMs, end - start)) / 1000);
}

/** Highest damage in any `windowMs` window, per second. */
function peakDps(hits: [number, number][], windowMs: number, durMs: number) {
  let best = 0, sum = 0, lo = 0;
  for (let hi = 0; hi < hits.length; hi++) {
    sum += hits[hi][1];
    while (hits[lo][0] <= hits[hi][0] - windowMs) sum -= hits[lo++][1];
    best = Math.max(best, sum);
  }
  return best / (Math.max(1, Math.min(windowMs, durMs)) / 1000);
}

function summary(): EncounterSummary {
  if (!fight) return emptySummary();
  const f = fight;
  const end = Date.now();
  const dur = Math.max(1000, end - f.start);
  const rollMs = db.settings.combat.rollingWindowS * 1000;
  const peakMs = db.settings.combat.peakWindowS * 1000;
  const hitsOf = (id?: string) => f.log.filter(([, a]) => !id || a === id).map(([t, , d]) => [t, d] as [number, number]);
  const actors = Object.values(f.actors).sort((a, b) => b.damage - a.damage);
  const total = actors.reduce((a, x) => a + x.damage, 0);
  actors.forEach((a, i) => {
    const h = hitsOf(a.id);
    a.rank = i + 1; a.dps = a.damage / (dur / 1000); a.rollingDps = rollingDps(h, end, rollMs, f.start); a.peakDps = peakDps(h, peakMs, dur);
    a.contribution = total ? a.damage / total : 0; a.critRate = a.hits ? a.crits / a.hits : 0;
  });
  const party = hitsOf();
  const timeline = Array.from({ length: Math.ceil(dur / 1000) }, (_, s) => {
    const bEnd = f.start + (s + 1) * 1000;
    const inBucket = f.log.filter(([t]) => t > bEnd - 1000 && t <= bEnd);
    return {
      t: s, damage: inBucket.reduce((a, [, , d]) => a + d, 0), personalDamage: inBucket.filter(([, a]) => a === 'demo-you').reduce((a, [, , d]) => a + d, 0),
      healing: 0, damageTaken: 0, partyDps: rollingDps(party, bEnd, rollMs, f.start), personalDps: rollingDps(hitsOf('demo-you'), bEnd, rollMs, f.start),
    };
  });
  return {
    ...emptySummary(), state: 'active', eventCount: f.hits, startMs: f.start, endMs: end, durationMs: dur, totalDamage: total, partyDps: total / (dur / 1000),
    partyRollingDps: rollingDps(party, end, rollMs, f.start), partyPeakDps: peakDps(party, peakMs, dur), critRate: f.hits ? f.crits / f.hits : 0, actors, timeline, personalId: 'demo-you',
  };
}

function snapshot(): LiveSnapshot {
  return { name: demo ? 'Demo: Training Construct' : '', provider: demo ? 'demo' : 'manual', confidence: demo ? 'simulated' : 'low', demoRunning: !!demo, liveGameAvailable: false, dropped: 0, lastSavedId: null, summary: summary(), version: Date.now() };
}

function demoTick() {
  if (!fight) fight = { start: Date.now(), actors: {}, hits: 0, crits: 0, log: [] };
  for (const [id, name, base] of DEMO_ACTORS) {
    const a = (fight.actors[id] ??= { id, name, kind: 'player', rank: 0, damage: 0, dps: 0, activeMs: 0, activeDps: 0, rollingDps: 0, peakDps: 0, contribution: 0, hits: 0, crits: 0, critRate: 0, critDamage: 0, maxHit: 0, healing: 0, effectiveHealing: 0, overhealing: 0, hps: 0, damageTaken: 0, deaths: 0 });
    const crit = Math.random() < 0.25;
    const dmg = Math.round(base * (0.85 + Math.random() * 0.3) * (crit ? 1.6 : 1));
    a.damage += dmg; a.hits += 1; a.maxHit = Math.max(a.maxHit, dmg);
    fight.log.push([Date.now(), id, dmg]);
    if (crit) { a.crits += 1; a.critDamage += dmg; fight.crits += 1; }
    fight.hits += 1;
  }
  emit('combat://snapshot', snapshot());
}

function stopFight(): number | null {
  if (!fight || fight.hits === 0) return null;
  const s = summary();
  s.state = 'ended';
  const row = save('encounters', { name: 'Demo: Training Construct', characterId: db.settings.activeCharacterId, buildId: null, startedAt: new Date(fight.start).toISOString(), endedAt: now(), durationMs: s.durationMs, totalDamage: s.totalDamage, totalHealing: 0, personalDps: s.actors.find((a) => a.id === 'demo-you')?.dps ?? 0, partyDps: s.partyDps, peakDps: s.partyPeakDps, critRate: s.critRate, eventCount: s.eventCount, boss: 'Training Construct (demo)', dungeon: '', zone: '', tags: 'demo', notes: '', favourite: false, provider: 'demo', confidence: 'simulated' });
  db.summaries[row.id] = s;
  persist();
  fight = null;
  emit('data://changed', { kinds: ['encounters'] });
  return row.id;
}

function overlayWidgets(profile: string): OverlayWidget[] {
  const saved = db.overlays[profile] ?? [];
  return OVERLAY_KINDS.map((k) => saved.find((w) => w.kind === k) ?? { kind: k, visible: false, x: null, y: null, width: k === 'dps' ? 340 : 280, height: k === 'dps' ? 230 : 200, opacity: 0.85, clickThrough: false, locked: false, fontScale: 1, compact: false, accent: null });
}

const PROVIDERS = [
  ['manual', 'Manual entry', 'available', 'Everything you type in is stored only on this PC.'],
  ['demo', 'Demonstration data', 'available', 'Simulated fights with fictional names. Never real game data.'],
  ['import-json', 'AS2 Tracker JSON import', 'available', 'Imports files in the documented AS2 Tracker JSON formats.'],
  ['import-csv', 'AS2 Tracker CSV import', 'available', 'Imports combat events and market prices from CSV.'],
  ['official-api', 'Official NCSOFT API', 'unavailable', 'No public AION 2 API exists (checked 2026-12-20).'],
  ['combat-log', 'Game combat log', 'unavailable', 'AION 2 does not write a combat log file that tools can read.'],
  ['screen-recognition', 'Screen recognition', 'unavailable', 'Reading the game screen has not been verified as permitted, so it is not built.'],
  ['packet-capture', 'Network capture', 'prohibited', 'Capturing game traffic is unauthorised network interception. AS2 Tracker will not do it.'],
].map(([id, name, status, reason]) => ({ id, name, status, capabilities: id === 'demo' ? ['combat.live', 'combat.demo'] : [], freshness: null, error: null, attribution: '-', confidence: id === 'demo' ? 'simulated' : 'none', regions: ['all'], reason }));

export async function mockInvoke(cmd: string, a: Record<string, unknown>): Promise<unknown> {
  const desktopOnly = () => fail('unavailable', 'This needs the desktop app (files, windows and notifications are not available in the browser preview).');
  switch (cmd) {
    case 'app_info': return { name: 'AS2 Tracker', version: '0.1.1', os: 'browser', arch: '', dataDir: 'localStorage', logDir: '-', debug: true };
    case 'diagnostics': return { appVersion: '0.1.1 (browser preview)', os: navigator.platform, arch: '', schemaVersion: 2, dbPath: 'localStorage', dbSizeBytes: (localStorage.getItem(KEY) ?? '').length, uptimeS: Math.round(performance.now() / 1000), memoryBytes: null, providers: PROVIDERS, recentErrors: [], startup: { schemaVersion: 2, migratedFrom: null, preMigrationBackup: null, recoveredFromCorruption: null, warnings: [] }, shortcuts: [], encounterCount: table('encounters').length, combatEventCount: 0 };
    case 'log_frontend_error': return null;
    case 'providers_list': return PROVIDERS;
    case 'settings_get': return db.settings;
    case 'settings_save': {
      const s = a.settings as AppSettings;
      if (!/^#[0-9a-fA-F]{6}$/.test(s.theme.accent)) fail('validation', 'Accent colour must be a colour like #D4AF37.');
      db.settings = s; persist(); emit('settings://changed', s); return s;
    }
    case 'settings_reset': db.settings = { ...defaultSettings(), onboarded: db.settings.onboarded, activeCharacterId: db.settings.activeCharacterId }; persist(); return db.settings;
    case 'reset_state': return resetState();
    case 'reset_from_countdown': {
      const at = new Date(Date.now() + Number(a.minutes) * 60000);
      const p = new Intl.DateTimeFormat('en-GB', { timeZone: String(a.timeZone), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
      const [h, m] = p.split(':').map(Number);
      const mins = (Math.floor((h * 60 + m + 2) / 5) * 5) % 1440;
      return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    }
    case 'time_zones': return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['UTC', 'Australia/Sydney', 'Asia/Seoul'];
    case 'notifications_list': return db.notifications.filter((n) => !n.cleared).slice().reverse();
    case 'notifications_mark_read': db.notifications.forEach((n) => { if (a.id == null || n.id === a.id) n.read = true; }); persist(); return null;
    case 'notifications_clear': db.notifications.forEach((n) => { n.cleared = true; n.read = true; }); persist(); return 0;
    case 'notify_event': case 'notification_test': {
      const key = String(a.key ?? `test:${Date.now()}`);
      if (db.notifications.some((n) => n.key === key)) return false;
      const n = { id: ++db.seq, key, category: String(a.category ?? 'system'), title: String(a.title ?? 'AS2 Tracker test notification'), body: String(a.body ?? 'Notifications are working.'), delivered: false, read: false, cleared: false, createdAt: now() };
      db.notifications.push(n); persist(); emit('notifications://new', n); return true;
    }
    case 'shortcuts_status': return db.settings.shortcuts.map((s) => ({ ...s, enabled: s.enabled && db.settings.shortcutsEnabled, registered: false, error: 'Global shortcuts need the desktop app.' }));
    case 'open_external': window.open(String(a.url), '_blank', 'noopener'); return null;
    case 'show_main': return null;

    case 'entity_list': return list(String(a.kind), (a.filter ?? {}) as never);
    case 'entity_get': { const r = table(String(a.kind)).find((x) => x.id === a.id); if (!r) fail('not_found', 'Not found'); return r; }
    case 'entity_save': { const r = save(String(a.kind), a.record as Record<string, unknown>); emit('data://changed', { kinds: [a.kind] }); return r; }
    case 'entity_save_many': {
      // All or nothing, written once (like the Rust transaction).
      const before = JSON.stringify(db);
      try {
        const r = (a.records as Record<string, unknown>[]).map((x) => save(String(a.kind), x, false));
        persist(); emit('data://changed', { kinds: [a.kind] }); return r;
      } catch (e) {
        db = JSON.parse(before) as Store;
        throw e;
      }
    }
    case 'entity_delete': remove(String(a.kind), Number(a.id)); emit('data://changed', { kinds: [a.kind] }); return null;

    case 'tasks_board': return board(Number(a.characterId));
    case 'tasks_set_count': {
      const row = board(Number(a.characterId)).find((r) => r.task.id === a.taskId);
      if (!row) fail('not_found', 'Task');
      const c = Math.max(0, Math.min(Number(row!.task.targetCount), Number(a.count)));
      db.progress[`${a.taskId}|${row!.scopeKey}|${row!.periodKey}`] = c; persist();
      emit('data://changed', { kinds: ['taskProgress'] });
      return { ...row, count: c, done: c >= Number(row!.task.targetCount) };
    }
    case 'tasks_reset': { const rows = board(Number(a.characterId)); let n = 0; for (const r of rows) { const k = `${r.task.id}|${r.scopeKey}|${r.periodKey}`; if ((a.includeShared || r.task.scope === 'character') && k in db.progress) { delete db.progress[k]; n++; } } persist(); return n; }
    case 'tasks_overview': return table('characters').filter((c) => !c.archived).map((c) => { const rows = board(c.id); const done = rows.filter((r) => r.done).length; const d = rows.filter((r) => r.task.period === 'daily'); const w = rows.filter((r) => r.task.period === 'weekly'); return { characterId: c.id, name: c.name, done, total: rows.length, dailyDone: d.filter((r) => r.done).length, dailyTotal: d.length, weeklyDone: w.filter((r) => r.done).length, weeklyTotal: w.length }; });
    case 'tasks_history': return [];

    case 'combat_snapshot': return snapshot();
    case 'combat_demo': if (a.enabled && !db.settings.demoMode) fail('unavailable', 'Demo data is turned off. Turn on "Allow demo data" in Settings > Data sources.'); if (a.enabled && !demo) demo = setInterval(demoTick, 500); if (!a.enabled && demo) { clearInterval(demo); demo = null; } emit('combat://snapshot', snapshot()); return null;
    case 'combat_start': stopFight(); fight = { start: Date.now(), actors: {}, hits: 0, crits: 0, log: [] }; return null;
    case 'combat_stop': case 'combat_reset': { const id = cmd === 'combat_stop' || a.save ? stopFight() : null; fight = null; emit('combat://snapshot', snapshot()); return id; }
    case 'combat_pause': return true;
    case 'encounter_detail': { const e = table('encounters').find((x) => x.id === a.id); if (!e) fail('not_found', 'Encounter'); return { encounter: e, summary: db.summaries[Number(a.id)] ?? emptySummary() }; }
    case 'encounter_events': return [];
    case 'combat_apply_retention': return 0;

    case 'overlay_state': return { profile: db.settings.activeOverlayProfile, editMode: false, widgets: overlayWidgets(db.settings.activeOverlayProfile), open: [] };
    case 'overlay_profiles': return db.profiles;
    case 'overlay_save_widget': { const p = db.settings.activeOverlayProfile; const ws = overlayWidgets(p).map((w) => (w.kind === (a.widget as OverlayWidget).kind ? (a.widget as OverlayWidget) : w)); db.overlays[p] = ws; persist(); return null; }
    case 'overlay_apply_profile': db.settings.activeOverlayProfile = String(a.name); persist(); return null;
    case 'overlay_create_profile': if (db.profiles.some((p) => p.name === a.name)) fail('validation', 'A profile with that name already exists.'); db.profiles.push({ id: ++db.seq, name: String(a.name), builtin: false }); persist(); return null;
    case 'overlay_delete_profile': db.profiles = db.profiles.filter((p) => p.builtin || p.name !== a.name); persist(); return null;
    case 'overlay_reset_profile': delete db.overlays[String(a.name)]; persist(); return null;
    case 'overlay_monitors': return [{ name: 'Browser', x: 0, y: 0, width: screen.width, height: screen.height, scale: devicePixelRatio, primary: true }];
    case 'overlay_toggle': case 'overlay_set_edit': case 'overlay_hide_all': case 'overlay_move_to_monitor': return desktopOnly();
    case 'backups_list': return [];
    default: return desktopOnly();
  }
}
