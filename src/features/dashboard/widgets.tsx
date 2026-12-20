/** Dashboard cards. Each shows where its data comes from. */
import type { ComponentType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import { api } from '@/services/api';
import { useActiveCharacter, useList, useNow, useResetState, useTaskBoard, keys, useSettings } from '@/hooks/data';
import { useCombat } from '@/stores/combat';
import { useUi, reportError, type SectionId } from '@/stores/ui';
import { Badge, Button, ProgressBar, SourceBadge, Stat, type SourceKind } from '@/components/ui';
import { countdown, dateTime, duration, kina, num, pct } from '@/utils/format';
import { farmingStats, groupProgress } from '@/utils/calc';
import { nextSpawn } from '@/features/bosses/spawn';
import type { WidgetId } from './layouts';

export interface WidgetDef {
  id: WidgetId;
  title: string;
  section: SectionId;
  /** Static label, or a hook returning the label from live state. */
  source: SourceKind | (() => SourceKind);
  Body: ComponentType;
}

function Empty({ text, to, action }: { text: string; to: SectionId; action: string }) {
  const navigate = useUi((s) => s.navigate);
  return (
    <div className="flex h-full flex-col items-start justify-center gap-2 text-sm text-muted">
      <p>{text}</p>
      <Button size="sm" variant="outline" onClick={() => navigate(to)}>
        <Plus /> {action}
      </Button>
    </div>
  );
}

function Resets() {
  const now = useNow(1000);
  const { data: r } = useResetState();
  if (!r) return null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Daily reset in" value={countdown(r.dailyNext, now)} sub={dateTime(r.dailyNext)} />
        <Stat label="Weekly reset in" value={countdown(r.weeklyNext, now)} sub={dateTime(r.weeklyNext)} />
      </div>
      {!r.confirmed && <p className="text-xs text-warning">Reset times are community estimates. Confirm them in Settings &gt; Resets.</p>}
    </div>
  );
}

function Tasks() {
  const { id, character } = useActiveCharacter();
  const { data: rows } = useTaskBoard(id);
  if (!character) return <Empty text="Add a character to track daily and weekly tasks." to="characters" action="Add character" />;
  const list = rows ?? [];
  const done = list.filter((r) => r.done).length;
  const open = list.filter((r) => !r.done).slice(0, 6);
  const bump = (taskId: number, count: number) => api.tasksSetCount(taskId, id!, count).catch((e) => reportError(e));
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted">{character.name}</span>
        <span className="tabular font-medium">{done} / {list.length} done</span>
      </div>
      <ProgressBar value={done} max={list.length || 1} label="Tasks done" tone="success" />
      <ul className="space-y-1 pt-1">
        {open.map((r) => (
          <li key={r.task.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{r.task.name}</span>
            <span className="flex items-center gap-2">
              <span className="tabular text-xs text-muted">{r.count}/{r.task.targetCount}</span>
              <Button size="sm" variant="ghost" aria-label={`Add one to ${r.task.name}`} onClick={() => bump(r.task.id!, r.count + 1)}>
                +1
              </Button>
            </span>
          </li>
        ))}
        {open.length === 0 && list.length > 0 && <li className="text-sm text-success">Everything is done for this period.</li>}
      </ul>
    </div>
  );
}

function Combat() {
  const s = useCombat((x) => x.snapshot);
  const navigate = useUi((x) => x.navigate);
  if (!s || s.summary.eventCount === 0) {
    return (
      <div className="space-y-2 text-sm text-muted">
        <p>No fight in progress. Live game combat data is not available (no permitted source exists). Start the demo or import a log.</p>
        <Button size="sm" variant="outline" onClick={() => navigate('dps')}>Open the meter <ArrowRight /></Button>
      </div>
    );
  }
  const me = s.summary.actors.find((a) => a.id === s.summary.personalId);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Stat label="Party DPS" value={num(s.summary.partyDps)} />
      <Stat label="Your DPS" value={me ? num(me.dps) : '–'} sub={me ? `${pct(me.contribution)} of damage` : 'Not identified'} />
      <Stat label="Duration" value={duration(s.summary.durationMs)} />
      <Stat label="State" value={<span className="capitalize">{s.summary.state}</span>} />
    </div>
  );
}

function Characters() {
  const { data } = useQuery({ queryKey: [...keys.tasks, 'overview'], queryFn: api.tasksOverview });
  if (!data?.length) return <Empty text="No characters yet." to="characters" action="Add character" />;
  return (
    <ul className="space-y-2">
      {data.map((c) => (
        <li key={c.characterId}>
          <div className="flex justify-between text-sm">
            <span className="truncate">{c.name}</span>
            <span className="tabular text-xs text-muted">D {c.dailyDone}/{c.dailyTotal} · W {c.weeklyDone}/{c.weeklyTotal}</span>
          </div>
          <ProgressBar className="mt-1" value={c.done} max={c.total || 1} label={`${c.name} tasks`} />
        </li>
      ))}
    </ul>
  );
}

function RecentEncounters() {
  const { data } = useList('encounters', { limit: 6 });
  const navigate = useUi((s) => s.navigate);
  if (!data?.length) return <Empty text="No saved fights yet." to="dps" action="Open the meter" />;
  return (
    <ul className="space-y-1.5">
      {data.map((e) => (
        <li key={e.id}>
          <button className="flex w-full items-center justify-between gap-2 rounded px-1 py-0.5 text-left text-sm hover:bg-hover" onClick={() => navigate('history', String(e.id))}>
            <span className="min-w-0 truncate">{e.name}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="tabular text-xs text-muted">{num(e.personalDps || e.partyDps)} DPS</span>
              <SourceBadge source={e.provider} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Quests() {
  const { id } = useActiveCharacter();
  const { data } = useList('quests', id != null ? { characterId: id, includeShared: true } : {});
  const active = (data ?? []).filter((q) => q.status === 'active').sort((a, b) => b.priority - a.priority);
  const done = (data ?? []).filter((q) => q.status === 'completed').length;
  if (!data?.length) return <Empty text="No quests tracked." to="quests" action="Add quest" />;
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm"><span className="text-muted">Active</span><span className="tabular">{active.length}</span></div>
      <div className="flex justify-between text-sm"><span className="text-muted">Completed</span><span className="tabular">{done} / {data.length}</span></div>
      <ul className="space-y-1 pt-1 text-sm">
        {active.slice(0, 4).map((q) => <li key={q.id} className="truncate">• {q.name}</li>)}
      </ul>
    </div>
  );
}

function Farming() {
  const { data: sessions } = useList('farmingSessions', { limit: 1 });
  const s = sessions?.[0];
  const { data: loot } = useList('farmingLoot', { parentId: s?.id ?? -1 }, !!s);
  const { data: exp } = useList('farmingExpenses', { parentId: s?.id ?? -1 }, !!s);
  const now = useNow(5000);
  if (!s) return <Empty text="No farming sessions yet." to="farming" action="Start a session" />;
  const st = farmingStats(s, loot ?? [], exp ?? [], now);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="truncate">{s.location || 'Session'}</span>
        <Badge tone={st.running ? (st.paused ? 'warning' : 'success') : 'neutral'}>{st.running ? (st.paused ? 'Paused' : 'Running') : 'Ended'}</Badge>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Net Kina" value={num(st.netKina)} />
        <Stat label="Kina / hour" value={num(st.kinaPerHour)} sub={st.kinaPerHour == null ? 'Needs 1 active minute' : undefined} />
      </div>
      {st.running && s.kinaEnd == null && <p className="text-xs text-muted">Net Kina updates when you enter the end balance.</p>}
    </div>
  );
}

function Bosses() {
  const { data: bosses } = useList('bosses');
  const { data: obs } = useList('bossObservations', { limit: 500 });
  const now = useNow(1000);
  const rows = (bosses ?? [])
    .map((b) => ({ b, n: nextSpawn(b, (obs ?? []).filter((o) => o.bossId === b.id), now) }))
    .filter((x) => x.n)
    .sort((a, b) => a.n!.at - b.n!.at)
    .slice(0, 5);
  if (!bosses?.length) return <Empty text="No bosses tracked." to="bosses" action="Add boss" />;
  if (!rows.length) return <p className="text-sm text-muted">Record a defeat time and respawn interval to see estimates.</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map(({ b, n }) => (
        <li key={b.id} className="flex items-center justify-between gap-2">
          <span className="truncate">{b.name}</span>
          <span className="flex items-center gap-2">
            <span className="tabular">{n!.at <= now ? 'window open' : countdown(new Date(n!.at).toISOString(), now)}</span>
            <Badge tone={n!.confirmed ? 'success' : 'warning'}>{n!.confirmed ? 'Official' : 'Estimated'}</Badge>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Dungeons() {
  const { id } = useActiveCharacter();
  const { data: dungeons } = useList('dungeons');
  const { data: runs } = useList('dungeonRuns', id != null ? { characterId: id, limit: 500 } : { limit: 500 });
  const { data: r } = useResetState();
  if (!dungeons?.length) return <Empty text="No dungeons tracked." to="dungeons" action="Add dungeon" />;
  return (
    <ul className="space-y-1.5 text-sm">
      {dungeons.slice(0, 6).map((d) => {
        const mine = (runs ?? []).filter((x) => x.dungeonId === d.id);
        const today = r ? mine.filter((x) => x.runAt >= r.dailyStart).length : 0;
        const week = r ? mine.filter((x) => x.runAt >= r.weeklyStart).length : 0;
        return (
          <li key={d.id} className="flex justify-between gap-2">
            <span className="truncate">{d.name}</span>
            <span className="tabular text-xs text-muted">
              {d.dailyLimit != null ? `${today}/${d.dailyLimit} today` : `${today} today`} · {d.weeklyLimit != null ? `${week}/${d.weeklyLimit} wk` : `${week} wk`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Collections() {
  const { data: items } = useList('collectionItems');
  const { data: cols } = useList('collections');
  if (!cols?.length) return <Empty text="No collections tracked." to="collections" action="Add collection" />;
  const byCol = groupProgress(items ?? [], (i) => cols.find((c) => c.id === i.collectionId)?.name ?? '', (i) => i.completed);
  const done = (items ?? []).filter((i) => i.completed).length;
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm"><span className="text-muted">Overall</span><span className="tabular">{done} / {items?.length ?? 0}</span></div>
      <ProgressBar value={done} max={items?.length || 1} label="Collections overall" tone="info" />
      <ul className="space-y-1 pt-1 text-xs">
        {byCol.slice(0, 4).map((g) => <li key={g.group} className="flex justify-between"><span className="truncate">{g.group}</span><span className="tabular text-muted">{pct(g.pct)}</span></li>)}
      </ul>
    </div>
  );
}

function Pets() {
  const { data } = useList('pets');
  if (!data?.length) return <Empty text="No pets tracked." to="pets" action="Add pet" />;
  const owned = data.filter((p) => p.owned).length;
  const attempts = data.reduce((a, p) => a + p.attempts, 0);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Stat label="Owned" value={`${owned} / ${data.length}`} />
      <Stat label="Attempts logged" value={num(attempts)} />
      <ProgressBar className="col-span-2" value={owned} max={data.length} label="Pets owned" tone="success" />
    </div>
  );
}

function Economy() {
  const { data: items } = useList('marketItems');
  const { data: prices } = useList('marketPrices', { limit: 1000 });
  const watched = (items ?? []).filter((i) => i.watch).slice(0, 6);
  if (!watched.length) return <Empty text="Watch an item to see its latest price here." to="economy" action="Open economy" />;
  return (
    <ul className="space-y-1.5 text-sm">
      {watched.map((i) => {
        const p = (prices ?? []).filter((x) => x.itemId === i.id).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
        return (
          <li key={i.id} className="flex justify-between gap-2">
            <span className="truncate">{i.name}</span>
            <span className="tabular text-xs">{p ? kina(p.price) : 'no price yet'}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Notifications() {
  const { data } = useQuery({ queryKey: keys.notifications, queryFn: () => api.notifications(200) });
  const list = (data ?? []).slice(0, 5);
  if (!list.length) return <p className="text-sm text-muted">No notifications.</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {list.map((n) => (
        <li key={n.id}>
          <p className="truncate">{n.title}</p>
          <p className="text-xs text-muted">{dateTime(n.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}

function Sources() {
  const { data } = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const { data: settings } = useSettings();
  const tone = { available: 'success', running: 'success', unavailable: 'neutral', prohibited: 'danger', error: 'danger' } as const;
  return (
    <ul className="space-y-1 text-sm">
      {(data ?? []).map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-2" title={p.reason}>
          <span className="truncate">{p.name}</span>
          <Badge tone={tone[p.status]}>{p.status}</Badge>
        </li>
      ))}
      {settings && <li className="pt-1 text-xs text-muted">Demo mode is {settings.demoMode ? 'on' : 'off'}.</li>}
    </ul>
  );
}

const useCombatSource = (): SourceKind => {
  const s = useCombat((x) => x.snapshot);
  return s?.provider === 'demo' || s?.demoRunning ? 'simulated' : s && s.summary.eventCount > 0 ? 'imported' : 'unavailable';
};

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  resets: { id: 'resets', title: 'Reset timers', section: 'tasks', source: 'manual', Body: Resets },
  tasks: { id: 'tasks', title: "Today's tasks", section: 'tasks', source: 'manual', Body: Tasks },
  combat: { id: 'combat', title: 'Current fight', section: 'dps', source: useCombatSource, Body: Combat },
  characters: { id: 'characters', title: 'Characters', section: 'characters', source: 'manual', Body: Characters },
  recentEncounters: { id: 'recentEncounters', title: 'Recent fights', section: 'history', source: 'manual', Body: RecentEncounters },
  quests: { id: 'quests', title: 'Quests', section: 'quests', source: 'manual', Body: Quests },
  farming: { id: 'farming', title: 'Farming', section: 'farming', source: 'manual', Body: Farming },
  bosses: { id: 'bosses', title: 'Boss timers', section: 'bosses', source: 'manual', Body: Bosses },
  dungeons: { id: 'dungeons', title: 'Dungeon entries', section: 'dungeons', source: 'manual', Body: Dungeons },
  collections: { id: 'collections', title: 'Collections', section: 'collections', source: 'manual', Body: Collections },
  pets: { id: 'pets', title: 'Pets', section: 'pets', source: 'manual', Body: Pets },
  economy: { id: 'economy', title: 'Watched prices', section: 'economy', source: 'manual', Body: Economy },
  notifications: { id: 'notifications', title: 'Notifications', section: 'settings', source: 'manual', Body: Notifications },
  sources: { id: 'sources', title: 'Data sources', section: 'settings', source: 'manual', Body: Sources },
};
