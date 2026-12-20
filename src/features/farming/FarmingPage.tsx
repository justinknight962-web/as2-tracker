import { useEffect, useMemo, useState } from 'react';
import { Download, Pause, Play, Plus, Sprout, Square, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, NumberInput, Select, EmptyState, IconButton, Notice, ProgressBar, Stat, SourceBadge } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { BarSeriesChart, ChartCard } from '@/components/charts';
import { useActiveCharacter, useList, useNow, useRemove, useSave } from '@/hooks/data';
import { api } from '@/services/api';
import { pickSave } from '@/services/files';
import { confirmAction, reportError, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime, duration, hours, kina, num } from '@/utils/format';
import { farmingStats, goalEta } from '@/utils/calc';
import type { FarmingSession } from '@/bindings/FarmingSession';
import type { FarmingLoot } from '@/bindings/FarmingLoot';
import type { FarmingExpense } from '@/bindings/FarmingExpense';

export default function FarmingPage() {
  const { id: charId, character } = useActiveCharacter();
  const { data: sessions } = useList('farmingSessions');
  const { data: loot } = useList('farmingLoot');
  const { data: expenses } = useList('farmingExpenses');
  const running = (sessions ?? []).find((s) => !s.endedAt) ?? null;
  const ended = (sessions ?? []).filter((s) => s.endedAt);

  async function exportCsv() {
    try {
      const path = await pickSave('Export farming sessions', 'as2-tracker-farming.csv', [{ name: 'CSV', extensions: ['csv'] }]);
      if (!path) return;
      const n = await api.farmingExportCsv(path);
      toast({ tone: 'success', title: `Exported ${n} sessions`, body: path });
    } catch (e) {
      reportError(e, 'Export failed');
    }
  }

  const history = useMemo(() => ended.map((s) => ({ s, st: farmingStats(s, (loot ?? []).filter((l) => l.sessionId === s.id), (expenses ?? []).filter((e) => e.sessionId === s.id)) })), [ended, loot, expenses]);
  const perSession = history.slice(0, 15).reverse().map(({ s, st }, i) => ({ label: `${i + 1}. ${s.location || 'Session'}`.slice(0, 18), kph: Math.round(st.kinaPerHour ?? 0) }));
  const byLocation = [...history.reduce((m, { s, st }) => {
    const k = s.location || 'Unspecified';
    const cur = m.get(k) ?? { net: 0, ms: 0 };
    m.set(k, { net: cur.net + st.netKina, ms: cur.ms + st.activeMs });
    return m;
  }, new Map<string, { net: number; ms: number }>()).entries()].map(([location, v]) => ({ location, kph: v.ms >= 60_000 ? Math.round(v.net / (v.ms / 3_600_000)) : 0 })).sort((a, b) => b.kph - a.kph).slice(0, 10);

  return (
    <div className="space-y-4">
      <PageHeader
        title={sections.farming.label}
        description="Time a farming session, note loot and costs, and see Kina per hour. Profit counts only Kina you actually have: unsold loot is shown separately as an estimate."
        actions={<Button onClick={exportCsv} disabled={!sessions?.length}><Download /> Export CSV</Button>}
      />
      {running ? <ActiveSession s={running} loot={(loot ?? []).filter((l) => l.sessionId === running.id)} expenses={(expenses ?? []).filter((e) => e.sessionId === running.id)} /> : <StartForm charId={charId} charKina={character?.kina ?? 0} />}
      {history.length > 0 && (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard title="Kina per hour, recent sessions" table={{ columns: ['Session', 'Kina/h'], rows: perSession.map((p) => [p.label, p.kph]) }}>
              <BarSeriesChart data={perSession} x="label" series={[{ key: 'kph', label: 'Kina/h' }]} height={220} />
            </ChartCard>
            <ChartCard title="Kina per hour by location" table={{ columns: ['Location', 'Kina/h'], rows: byLocation.map((p) => [p.location, p.kph]) }}>
              <BarSeriesChart data={byLocation} x="location" series={[{ key: 'kph', label: 'Kina/h' }]} height={220} horizontal />
            </ChartCard>
          </div>
          <SessionsTable rows={history} />
        </>
      )}
    </div>
  );
}

function StartForm({ charId, charKina }: { charId: number | null; charKina: number }) {
  const save = useSave('farmingSessions');
  const [location, setLocation] = useState('');
  const [activity, setActivity] = useState('mobs');
  const [kinaStart, setKinaStart] = useState<number | null>(charKina || null);
  const [goal, setGoal] = useState<number | null>(null);
  return (
    <Card>
      <CardTitle>Start a session</CardTitle>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Location" className="w-56">{(id) => <Input id={id} value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} />}</Field>
        <Field label="Activity" className="w-40">{(id) => <Select id={id} value={activity} onChange={(e) => setActivity(e.target.value)} options={['mobs', 'gathering', 'crafting', 'dungeon', 'boss', 'other'].map((x) => ({ value: x, label: x }))} />}</Field>
        <Field label="Kina now" className="w-40" hint="Your balance at the start.">{(id) => <NumberInput id={id} allowEmpty value={kinaStart} min={0} onChange={setKinaStart} />}</Field>
        <Field label="Goal (net Kina)" className="w-40" hint="Optional.">{(id) => <NumberInput id={id} allowEmpty value={goal} min={0} onChange={setGoal} />}</Field>
        <Button variant="primary" size="lg" onClick={() => save.mutate({ characterId: charId, location: location.trim(), activity, startedAt: new Date().toISOString(), endedAt: null, pausedMs: 0, pausedSince: null, kinaStart: kinaStart ?? 0, kinaEnd: null, itemSales: 0, unsoldValue: 0, expGained: 0, goalKina: goal, notes: '', source: 'manual' })}>
          <Play /> Start
        </Button>
      </div>
    </Card>
  );
}

function ActiveSession({ s, loot, expenses }: { s: FarmingSession; loot: FarmingLoot[]; expenses: FarmingExpense[] }) {
  const now = useNow(1000);
  const save = useSave('farmingSessions');
  const remove = useRemove('farmingSessions');
  const saveLoot = useSave('farmingLoot');
  const removeLoot = useRemove('farmingLoot');
  const saveExp = useSave('farmingExpenses');
  const removeExp = useRemove('farmingExpenses');
  const [stopping, setStopping] = useState(false);
  const [kinaNow, setKinaNow] = useState<number | null>(s.kinaEnd);
  const [item, setItem] = useState({ name: '', qty: 1 as number | null, value: 0 as number | null, sold: false });
  const [exp, setExp] = useState({ category: 'consumables', amount: null as number | null });
  const st = farmingStats(s, loot, expenses, now);
  const eta = goalEta(s.goalKina, st.netKina, st.kinaPerHour);

  useEffect(() => {
    if (eta?.reached) void api.notify('farmingGoal', 'Farming goal reached', `You reached ${num(s.goalKina)} net Kina at ${s.location || 'your session'}.`, `goal:${s.id}`).catch(() => {});
  }, [eta?.reached, s.goalKina, s.id, s.location]);

  const pause = () => save.mutate(st.paused ? { ...s, pausedMs: s.pausedMs + Math.max(0, now - Date.parse(s.pausedSince!)), pausedSince: null } : { ...s, pausedSince: new Date().toISOString() });

  return (
    <Card className="border-accent/60">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-lg font-semibold">{s.location || 'Farming session'}</h2>
        <Badge tone={st.paused ? 'warning' : 'success'}>{st.paused ? 'Paused' : 'Running'}</Badge>
        <SourceBadge source="manual" />
        <div className="ml-auto flex gap-2">
          <Button onClick={pause}>{st.paused ? <Play /> : <Pause />} {st.paused ? 'Resume' : 'Pause'}</Button>
          <Button variant="primary" onClick={() => setStopping(true)}><Square /> Stop</Button>
          <IconButton label="Discard session" icon={Trash2} onClick={async () => { if (await confirmAction({ title: 'Discard this session?', body: 'Its loot and expenses are deleted.', danger: true, confirmLabel: 'Discard' })) remove.mutate(s.id!); }} />
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Active time" value={duration(st.activeMs)} sub={st.durationMs > st.activeMs ? `${duration(st.durationMs - st.activeMs)} paused` : undefined} />
        <Stat label="Net Kina" value={num(st.netKina)} sub={s.kinaEnd == null ? 'Enter current Kina below' : undefined} />
        <Stat label="Kina / hour" value={num(st.kinaPerHour)} />
        <Stat label="Items / hour" value={num(st.itemsPerHour, 1)} />
        <Stat label="Expenses" value={num(st.expenses)} />
        <Stat label="Unsold loot (estimate)" value={num(st.unsoldValue)} sub="Not counted as profit" />
      </div>
      {eta && (
        <div className="mt-3">
          <div className="flex justify-between text-xs text-muted"><span>Goal {kina(s.goalKina)}</span><span>{eta.reached ? 'Reached' : `${num(eta.remaining)} to go · ${eta.hours == null ? 'no estimate yet' : `about ${hours(eta.hours)} at this rate`}`}</span></div>
          <ProgressBar className="mt-1" value={Math.max(0, st.netKina)} max={s.goalKina ?? 1} label="Goal progress" tone="success" />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="Kina now" className="w-40">{(id) => <NumberInput id={id} allowEmpty value={kinaNow} min={0} onChange={setKinaNow} />}</Field>
        <Button onClick={() => save.mutate({ ...s, kinaEnd: kinaNow })}>Update balance</Button>
        <span className="text-xs text-muted">Started with {kina(s.kinaStart)} at {dateTime(s.startedAt)}.</span>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <CardTitle>Loot</CardTitle>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!item.name.trim()) return; saveLoot.mutate({ sessionId: s.id!, itemName: item.name.trim(), quantity: Math.max(1, item.qty ?? 1), unitValue: Math.max(0, item.value ?? 0), sold: item.sold, source: 'manual' }); setItem({ name: '', qty: 1, value: 0, sold: false }); }}>
            <Field label="Item" className="w-40">{(id) => <Input id={id} value={item.name} maxLength={120} onChange={(e) => setItem({ ...item, name: e.target.value })} />}</Field>
            <Field label="Qty" className="w-20">{(id) => <NumberInput id={id} allowEmpty value={item.qty} min={1} onChange={(v) => setItem({ ...item, qty: v })} />}</Field>
            <Field label="Value each" className="w-28">{(id) => <NumberInput id={id} allowEmpty value={item.value} min={0} onChange={(v) => setItem({ ...item, value: v })} />}</Field>
            <Checkbox className="mb-2" checked={item.sold} onChange={(v) => setItem({ ...item, sold: v })} label="Sold" />
            <Button type="submit" disabled={!item.name.trim()}><Plus /> Add</Button>
          </form>
          <ul className="mt-2 max-h-48 overflow-y-auto text-sm">
            {loot.map((l) => <li key={l.id} className="flex items-center justify-between border-b border-line/50 py-1"><span>{l.quantity} × {l.itemName} <span className="text-xs text-muted">({num(l.unitValue)} each{l.sold ? ', sold' : ''})</span></span><span className="flex items-center gap-1"><Checkbox checked={l.sold} onChange={(v) => saveLoot.mutate({ ...l, sold: v })} label={<span className="sr-only">Sold</span>} /><IconButton label="Delete loot" icon={Trash2} onClick={() => removeLoot.mutate(l.id!)} /></span></li>)}
          </ul>
          <p className="mt-1 text-[11px] text-muted">Loot marked sold should also be reflected in your Kina balance or “Item sales” when you stop.</p>
        </div>
        <div>
          <CardTitle>Expenses</CardTitle>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!exp.amount) return; saveExp.mutate({ sessionId: s.id!, category: exp.category, amount: Math.max(0, exp.amount), notes: '', source: 'manual' }); setExp({ ...exp, amount: null }); }}>
            <Field label="Type" className="w-36">{(id) => <Select id={id} value={exp.category} onChange={(e) => setExp({ ...exp, category: e.target.value })} options={['consumables', 'repair', 'other'].map((x) => ({ value: x, label: x }))} />}</Field>
            <Field label="Kina" className="w-32">{(id) => <NumberInput id={id} allowEmpty value={exp.amount} min={0} onChange={(v) => setExp({ ...exp, amount: v })} />}</Field>
            <Button type="submit" disabled={!exp.amount}><Plus /> Add</Button>
          </form>
          <ul className="mt-2 max-h-48 overflow-y-auto text-sm">
            {expenses.map((x) => <li key={x.id} className="flex items-center justify-between border-b border-line/50 py-1"><span>{x.category}: {kina(x.amount)}</span><IconButton label="Delete expense" icon={Trash2} onClick={() => removeExp.mutate(x.id!)} /></li>)}
          </ul>
          <p className="mt-1 text-[11px] text-muted">Only add costs not already taken out of your Kina balance, or they are counted twice.</p>
        </div>
      </div>
      {stopping && <StopDialog s={s} onClose={() => setStopping(false)} />}
    </Card>
  );
}

function StopDialog({ s, onClose }: { s: FarmingSession; onClose: () => void }) {
  const save = useSave('farmingSessions');
  const [kinaEnd, setKinaEnd] = useState<number | null>(s.kinaEnd);
  const [sales, setSales] = useState<number | null>(s.itemSales || null);
  const [exp, setExp] = useState<number | null>(s.expGained || null);
  const [unsold, setUnsold] = useState<number | null>(s.unsoldValue || null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Stop session" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={async () => {
      const now = Date.now();
      const pausedMs = s.pausedMs + (s.pausedSince ? Math.max(0, now - Date.parse(s.pausedSince)) : 0);
      await save.mutateAsync({ ...s, endedAt: new Date(now).toISOString(), pausedMs, pausedSince: null, kinaEnd, itemSales: sales ?? 0, expGained: exp ?? 0, unsoldValue: unsold ?? 0 });
      toast({ tone: 'success', title: 'Session saved' });
      onClose();
    }}>Save session</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kina now" hint={`Started with ${kina(s.kinaStart)}.`}>{(id) => <NumberInput id={id} allowEmpty value={kinaEnd} min={0} onChange={setKinaEnd} />}</Field>
        <Field label="Item sales (Kina received)" hint="Only sales not already in your balance.">{(id) => <NumberInput id={id} allowEmpty value={sales} min={0} onChange={setSales} />}</Field>
        <Field label="EXP gained">{(id) => <NumberInput id={id} allowEmpty value={exp} min={0} onChange={setExp} />}</Field>
        <Field label="Other unsold loot value (estimate)">{(id) => <NumberInput id={id} allowEmpty value={unsold} min={0} onChange={setUnsold} />}</Field>
      </div>
      <Notice className="mt-3" title="How profit is worked out">Net = (Kina now − Kina at start) + item sales − expenses. Kina/h = net ÷ active hours (paused time excluded). Unsold loot is never added to profit.</Notice>
    </Dialog>
  );
}

function SessionsTable({ rows }: { rows: { s: FarmingSession; st: ReturnType<typeof farmingStats> }[] }) {
  const remove = useRemove('farmingSessions');
  return (
    <Card className="p-0">
      <div className="px-4 pt-3"><CardTitle>Past sessions</CardTitle></div>
      {rows.length === 0 ? <EmptyState icon={Sprout} title="No finished sessions" /> : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-sm" aria-label="Past farming sessions">
            <thead className="sticky top-0 bg-card text-left text-xs text-muted"><tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Location</th><th className="px-4 py-2 text-right">Active</th><th className="px-4 py-2 text-right">Net Kina</th><th className="px-4 py-2 text-right">Kina/h</th><th className="px-4 py-2 text-right">Unsold (est.)</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="tabular">
              {rows.map(({ s, st }) => (
                <tr key={s.id} className="border-t border-line/60">
                  <td className="px-4 py-1.5 text-muted">{dateTime(s.startedAt)}</td>
                  <td className="px-4 py-1.5">{s.location || '–'} <span className="text-xs text-muted">{s.activity}</span></td>
                  <td className="px-4 py-1.5 text-right">{duration(st.activeMs)}</td>
                  <td className="px-4 py-1.5 text-right">{s.kinaEnd == null ? <span className="text-muted">no end balance</span> : num(st.netKina)}</td>
                  <td className="px-4 py-1.5 text-right">{num(st.kinaPerHour)}</td>
                  <td className="px-4 py-1.5 text-right text-muted">{num(st.unsoldValue)}</td>
                  <td className="px-4 py-1.5 text-right"><IconButton label="Delete session" icon={Trash2} onClick={async () => { if (await confirmAction({ title: 'Delete this session?', body: 'Its loot and expenses are deleted too.', danger: true, confirmLabel: 'Delete' })) remove.mutate(s.id!); }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
