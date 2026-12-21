/**
 * Content of an overlay window ("index.html#/overlay/<kind>"). Display only:
 * it never sends input to the game. Unless it is locked, it can be dragged
 * from anywhere and resized from the corner grip. A click-through overlay
 * gets no mouse input until edit mode is on (handled by the backend).
 */
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GripHorizontal, X } from 'lucide-react';
import { api } from '@/services/api';
import { isTauri, listen } from '@/services/ipc';
import { keys, useActiveCharacter, useList, useNow, useResetState, useSettings, useTaskBoard } from '@/hooks/data';
import { useApplySettings, useBackendEvents } from '@/hooks/events';
import { useCombat } from '@/stores/combat';
import { overlayKinds } from '@/localisation/en';
import { countdown, duration, num, pct } from '@/utils/format';
import { farmingStats, groupProgress } from '@/utils/calc';
import { nextSpawn } from '@/features/bosses/spawn';
import { MeterBars } from '@/features/combat/components';
import type { OverlayWidget } from '@/bindings/OverlayWidget';
import type { OverlayState } from '@/bindings/OverlayState';
import { cn } from '@/utils/cn';

async function win() {
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  return getCurrentWindow();
}

export default function OverlayApp({ kind }: { kind: string }) {
  const { data: settings } = useSettings();
  useBackendEvents({ main: false });
  useApplySettings(settings);
  const { data: state } = useQuery({ queryKey: keys.overlay, queryFn: api.overlayState });
  const [widget, setWidget] = useState<OverlayWidget | null>(null);
  const [edit, setEdit] = useState(false);

  useEffect(() => {
    if (!state) return;
    const w = state.widgets.find((x) => x.kind === kind);
    if (w) setWidget(w);
    setEdit(state.editMode);
  }, [state, kind]);
  useEffect(() => {
    const offs = [
      listen<OverlayWidget>('overlay://widget', (w) => w.kind === kind && setWidget(w)),
      listen<boolean>('overlay://edit', setEdit),
      listen<OverlayState>('overlay://state', (s) => { setEdit(s.editMode); const w = s.widgets.find((x) => x.kind === kind); if (w) setWidget(w); }),
    ];
    return () => offs.forEach((p) => void p.then((f) => f()));
  }, [kind]);

  if (!widget) return null;
  const canMove = !widget.locked && isTauri();
  // Not data-tauri-drag-region: that only works on the element itself, and a
  // double-click on it would maximise the overlay.
  const drag = (e: MouseEvent) => {
    if (!canMove || e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    void win().then((w) => w.startDragging());
  };
  const resize = (e: MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    void win().then((w) => w.startResizeDragging('SouthEast'));
  };
  return (
    <div
      data-testid="overlay"
      onMouseDown={drag}
      title={canMove && !edit ? 'Drag to move' : undefined}
      className={cn('group relative flex h-screen flex-col overflow-hidden rounded-lg border text-fg', edit ? 'border-dashed border-accent' : 'border-line/70', canMove && 'cursor-move')}
      style={{ background: `color-mix(in srgb, var(--nx-panel) ${Math.round(widget.opacity * 100)}%, transparent)`, fontSize: `${widget.fontScale * (widget.compact ? 12 : 14)}px`, ...(widget.accent ? { ['--nx-accent' as string]: widget.accent } : {}) }}
    >
      <header className="flex shrink-0 items-center gap-1.5 border-b border-line/60 px-2 py-1">
        {canMove && <GripHorizontal className={cn('size-3.5 text-accent transition-opacity', edit ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')} aria-hidden />}
        <span className="flex-1 truncate font-display text-[0.85em] font-semibold uppercase tracking-wider text-accent">{overlayKinds[kind] ?? kind}</span>
        <OverlayBadge kind={kind} />
        {edit && <button aria-label="Hide this overlay" className="text-muted hover:text-fg" onClick={() => void api.overlayToggle(kind, false)}><X className="size-3.5" /></button>}
      </header>
      <div className="min-h-0 flex-1 overflow-hidden px-2 py-1.5">
        <OverlayBody kind={kind} compact={widget.compact} />
      </div>
      {edit && (
        <div className="border-t border-line/60 px-2 py-0.5 pr-5 text-[10px] text-muted">
          {widget.locked ? 'Locked (unlock in Overlay Manager)' : 'Edit mode: drag to move, resize from the corner'}
        </div>
      )}
      {canMove && (
        <button
          type="button"
          aria-label="Resize overlay"
          title="Drag to resize"
          onMouseDown={resize}
          className={cn('absolute bottom-0.5 right-0.5 size-3 cursor-se-resize border-b-2 border-r-2 border-accent transition-opacity', edit ? 'opacity-100' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}
        />
      )}
    </div>
  );
}

function OverlayBadge({ kind }: { kind: string }) {
  const snap = useCombat((s) => s.snapshot);
  if ((kind === 'dps' || kind === 'personal') && snap) {
    return snap.provider === 'demo' || snap.demoRunning
      ? <span className="rounded bg-warning/20 px-1 text-[0.7em] font-semibold text-warning">DEMO</span>
      : <span className="rounded bg-hover px-1 text-[0.7em] text-muted">{snap.summary.eventCount ? 'MANUAL' : 'NO LIVE DATA'}</span>;
  }
  if (kind === 'bosses') return <span className="rounded bg-warning/20 px-1 text-[0.7em] text-warning">ESTIMATED</span>;
  return null;
}

function OverlayBody({ kind, compact }: { kind: string; compact: boolean }) {
  switch (kind) {
    case 'dps': return <DpsBody compact={compact} />;
    case 'personal': return <PersonalBody />;
    case 'daily': return <DailyBody compact={compact} />;
    case 'quests': return <QuestsBody />;
    case 'farming': return <FarmingBody />;
    case 'bosses': return <BossesBody />;
    case 'dungeons': return <DungeonsBody />;
    case 'collections': return <CollectionsBody />;
    default: return <Muted>Unknown overlay.</Muted>;
  }
}

const Muted = ({ children }: { children: ReactNode }) => <p className="text-[0.9em] text-muted">{children}</p>;
const Row = ({ l, r, className }: { l: ReactNode; r: ReactNode; className?: string }) => <div className={cn('flex items-center justify-between gap-2', className)}><span className="min-w-0 truncate">{l}</span><span className="tabular shrink-0">{r}</span></div>;

function DpsBody({ compact }: { compact: boolean }) {
  const snap = useCombat((s) => s.snapshot);
  if (!snap || snap.summary.eventCount === 0) return <Muted>No fight. Live game data is unavailable; start the demo or import a fight in the main window.</Muted>;
  const s = snap.summary;
  return (
    <div className="space-y-1">
      <Row className="text-[0.85em] text-muted" l={snap.name} r={`${duration(s.durationMs)} · ${num(s.partyDps)} DPS`} />
      <MeterBars summary={s} compact max={compact ? 5 : 10} />
    </div>
  );
}

function PersonalBody() {
  const snap = useCombat((s) => s.snapshot);
  const me = snap?.summary.actors.find((a) => a.id === snap.summary.personalId);
  if (!me) return <Muted>Your character is not in the current fight.</Muted>;
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1">
      <Row l="DPS" r={num(me.dps)} /><Row l="Rolling" r={num(me.rollingDps)} />
      <Row l="Damage" r={num(me.damage)} /><Row l="Share" r={pct(me.contribution)} />
      <Row l="Crit" r={pct(me.critRate)} /><Row l="Max hit" r={num(me.maxHit)} />
    </div>
  );
}

function DailyBody({ compact }: { compact: boolean }) {
  const { id, character } = useActiveCharacter();
  const { data: rows } = useTaskBoard(id);
  const { data: r } = useResetState();
  const now = useNow(1000);
  if (!character) return <Muted>No active character.</Muted>;
  const open = (rows ?? []).filter((x) => !x.done);
  return (
    <div className="space-y-0.5">
      <Row className="text-[0.85em] text-muted" l={character.name} r={r ? `reset ${countdown(r.dailyNext, now)}` : ''} />
      {open.slice(0, compact ? 4 : 8).map((x) => <Row key={x.task.id} l={x.task.name} r={`${x.count}/${x.task.targetCount}`} />)}
      {open.length === 0 && <p className="text-success">All done.</p>}
    </div>
  );
}

function QuestsBody() {
  const { id } = useActiveCharacter();
  const { data: quests } = useList('quests', id != null ? { characterId: id, includeShared: true } : {});
  const { data: objectives } = useList('questObjectives');
  const active = (quests ?? []).filter((q) => q.status === 'active').sort((a, b) => b.priority - a.priority).slice(0, 4);
  if (!active.length) return <Muted>No active quests.</Muted>;
  return (
    <ul className="space-y-1">
      {active.map((q) => {
        const o = (objectives ?? []).filter((x) => x.questId === q.id).sort((a, b) => a.sortOrder - b.sortOrder);
        const next = o.find((x) => !x.done);
        return <li key={q.id}><Row l={<span className="font-medium">{q.name}</span>} r={o.length ? `${o.filter((x) => x.done).length}/${o.length}` : ''} />{next && <p className="truncate text-[0.85em] text-muted">→ {next.text}</p>}</li>;
      })}
    </ul>
  );
}

function FarmingBody() {
  const { data: sessions } = useList('farmingSessions', { limit: 1 });
  const s = sessions?.[0];
  const { data: loot } = useList('farmingLoot', { parentId: s?.id ?? -1 }, !!s);
  const { data: exp } = useList('farmingExpenses', { parentId: s?.id ?? -1 }, !!s);
  const now = useNow(1000);
  if (!s || s.endedAt) return <Muted>No session running.</Muted>;
  const st = farmingStats(s, loot ?? [], exp ?? [], now);
  return (
    <div className="space-y-0.5">
      <Row l={s.location || 'Session'} r={st.paused ? 'paused' : duration(st.activeMs)} />
      <Row l="Net Kina" r={s.kinaEnd == null ? 'enter balance' : num(st.netKina)} />
      <Row l="Kina / hour" r={num(st.kinaPerHour)} />
      <Row l="Items" r={num(st.itemCount)} />
      {s.goalKina != null && <Row l="Goal" r={`${pct(Math.max(0, st.netKina) / s.goalKina)}`} />}
    </div>
  );
}

function BossesBody() {
  const { data: bosses } = useList('bosses');
  const { data: obs } = useList('bossObservations', { limit: 2000 });
  const now = useNow(1000);
  const rows = (bosses ?? []).map((b) => ({ b, n: nextSpawn(b, (obs ?? []).filter((o) => o.bossId === b.id), now) })).filter((x) => x.n).sort((a, b) => a.n!.at - b.n!.at).slice(0, 6);
  if (!rows.length) return <Muted>No estimates yet.</Muted>;
  return <div className="space-y-0.5">{rows.map(({ b, n }) => <Row key={b.id} l={b.name} r={n!.at <= now ? 'window open' : countdown(new Date(n!.at).toISOString(), now)} />)}</div>;
}

function DungeonsBody() {
  const { id } = useActiveCharacter();
  const { data: dungeons } = useList('dungeons');
  const { data: runs } = useList('dungeonRuns', id != null ? { characterId: id, limit: 2000 } : { limit: 2000 });
  const { data: r } = useResetState();
  if (!dungeons?.length) return <Muted>No dungeons tracked.</Muted>;
  return (
    <div className="space-y-0.5">
      {dungeons.slice(0, 6).map((d) => {
        const mine = (runs ?? []).filter((x) => x.dungeonId === d.id);
        const today = r ? mine.filter((x) => x.runAt >= r.dailyStart).length : 0;
        const week = r ? mine.filter((x) => x.runAt >= r.weeklyStart).length : 0;
        const left = d.dailyLimit != null ? `${Math.max(0, d.dailyLimit - today)} left today` : d.weeklyLimit != null ? `${Math.max(0, d.weeklyLimit - week)} left this week` : `${today} today`;
        return <Row key={d.id} l={d.name} r={left} />;
      })}
    </div>
  );
}

function CollectionsBody() {
  const { data: cols } = useList('collections');
  const { data: items } = useList('collectionItems');
  const g = groupProgress(items ?? [], (i) => cols?.find((c) => c.id === i.collectionId)?.name ?? '', (i) => i.completed);
  if (!g.length) return <Muted>No collections tracked.</Muted>;
  return <div className="space-y-0.5">{g.slice(0, 6).map((x) => <Row key={x.group} l={x.group} r={`${x.done}/${x.total}`} />)}</div>;
}
