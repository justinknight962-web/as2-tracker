import { useState } from 'react';
import { Pencil, Plus, Swords, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, NumberInput, Select, Textarea, EmptyState, IconButton, ProgressBar, SourceBadge, Stat } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { BarSeriesChart, ChartCard } from '@/components/charts';
import { useActiveCharacter, useList, useRemove, useResetState, useSave } from '@/hooks/data';
import { confirmAction, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime, duration, pct } from '@/utils/format';
import type { Dungeon } from '@/bindings/Dungeon';
import type { Draft } from '@/services/entities';
import { cn } from '@/utils/cn';

const blank = (): Draft<Dungeon> => ({ name: '', difficulty: '', requirements: '', bosses: '', dailyLimit: null, weeklyLimit: null, notes: '', source: 'manual' });

export default function DungeonsPage() {
  const { data: dungeons } = useList('dungeons');
  const { id: charId, character } = useActiveCharacter();
  const { data: runs } = useList('dungeonRuns', charId != null ? { characterId: charId, includeShared: true, limit: 5000 } : { limit: 5000 });
  const { data: r } = useResetState();
  const [editing, setEditing] = useState<Draft<Dungeon> | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const sel = (dungeons ?? []).find((d) => d.id === selected) ?? null;
  const stats = (id: number) => {
    const mine = (runs ?? []).filter((x) => x.dungeonId === id);
    const done = mine.filter((x) => x.completed);
    const timed = done.filter((x) => x.durationS != null);
    return {
      today: r ? mine.filter((x) => x.runAt >= r.dailyStart).length : 0,
      week: r ? mine.filter((x) => x.runAt >= r.weeklyStart).length : 0,
      total: mine.length,
      rate: mine.length ? done.length / mine.length : null,
      avg: timed.length ? timed.reduce((a, x) => a + x.durationS!, 0) / timed.length : null,
      best: timed.length ? Math.min(...timed.map((x) => x.durationS!)) : null,
    };
  };
  return (
    <div className="space-y-4">
      <PageHeader title={sections.dungeons.label} description={`Entries are counted from the runs you log${character ? ` for ${character.name}` : ''}, per reset period. Limits are the numbers you enter.`} actions={<Button variant="primary" onClick={() => setEditing(blank())}><Plus /> Add dungeon</Button>} />
      {!dungeons?.length ? <EmptyState icon={Swords} title="No dungeons yet" body="Add the dungeons you run and their entry limits." /> : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
          <ul className="grid gap-2 md:grid-cols-2">
            {dungeons.map((d) => {
              const s = stats(d.id!);
              return (
                <li key={d.id}>
                  <button onClick={() => setSelected(d.id!)} aria-pressed={selected === d.id} className={cn('w-full rounded-lg border bg-card p-3 text-left hover:bg-hover', selected === d.id ? 'border-accent' : 'border-line')}>
                    <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{d.name}</span>{d.difficulty && <Badge>{d.difficulty}</Badge>}</div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div><div className="flex justify-between text-muted"><span>Today</span><span className="tabular">{s.today}{d.dailyLimit != null ? `/${d.dailyLimit}` : ''}</span></div>{d.dailyLimit != null && <ProgressBar className="mt-1" value={s.today} max={d.dailyLimit} label={`${d.name} today`} />}</div>
                      <div><div className="flex justify-between text-muted"><span>This week</span><span className="tabular">{s.week}{d.weeklyLimit != null ? `/${d.weeklyLimit}` : ''}</span></div>{d.weeklyLimit != null && <ProgressBar className="mt-1" value={s.week} max={d.weeklyLimit} label={`${d.name} this week`} tone="info" />}</div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          {sel ? <DungeonDetail dungeon={sel} stats={stats(sel.id!)} charId={charId} onEdit={() => setEditing(sel)} onClose={() => setSelected(null)} /> : <Card className="text-sm text-muted">Select a dungeon to log a run.</Card>}
        </div>
      )}
      {editing && <DungeonDialog value={editing} onClose={() => setEditing(null)} onSaved={setSelected} />}
    </div>
  );
}

function DungeonDetail({ dungeon, stats, charId, onEdit, onClose }: { dungeon: Dungeon; stats: { today: number; week: number; total: number; rate: number | null; avg: number | null; best: number | null }; charId: number | null; onEdit: () => void; onClose: () => void }) {
  const { data: runs } = useList('dungeonRuns', { parentId: dungeon.id! });
  const { data: encounters } = useList('encounters', { limit: 50 });
  const saveRun = useSave('dungeonRuns');
  const removeRun = useRemove('dungeonRuns');
  const remove = useRemove('dungeons');
  const [mins, setMins] = useState<number | null>(null);
  const [completed, setCompleted] = useState(true);
  const [loot, setLoot] = useState('');
  const [enc, setEnc] = useState<number | null>(null);
  const mine = (runs ?? []).filter((x) => charId == null || x.characterId === charId || x.characterId == null).sort((a, b) => b.runAt.localeCompare(a.runAt));
  const chart = mine.filter((x) => x.durationS != null).slice(0, 20).reverse().map((x, i) => ({ run: `#${i + 1}`, minutes: Math.round((x.durationS! / 60) * 10) / 10 }));
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start justify-between gap-2">
          <div><h2 className="font-display text-lg font-semibold">{dungeon.name}</h2><p className="text-xs text-muted">{[dungeon.difficulty, dungeon.requirements].filter(Boolean).join(' · ')}</p></div>
          <div className="flex items-center"><SourceBadge source={dungeon.source} /><IconButton label="Edit dungeon" icon={Pencil} onClick={onEdit} /><IconButton label="Delete dungeon" icon={Trash2} onClick={async () => { if (await confirmAction({ title: `Delete ${dungeon.name}?`, body: 'Its run log is deleted too.', danger: true, confirmLabel: 'Delete' })) { remove.mutate(dungeon.id!); onClose(); } }} /></div>
        </div>
        {dungeon.bosses && <p className="mt-2 text-sm"><span className="text-muted">Bosses: </span>{dungeon.bosses}</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Stat label="Runs" value={stats.total} />
          <Stat label="Clear rate" value={pct(stats.rate)} />
          <Stat label="Average / best" value={stats.avg == null ? '–' : `${duration(stats.avg * 1000)}`} sub={stats.best == null ? undefined : `best ${duration(stats.best * 1000)}`} />
        </div>
        <CardTitle className="mt-4">Log a run</CardTitle>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Clear time (minutes)">{(id) => <NumberInput id={id} allowEmpty value={mins} min={0} step={0.5} onChange={setMins} />}</Field>
          <Field label="Linked fight">{(id) => <Select id={id} value={enc ?? ''} onChange={(e) => setEnc(e.target.value ? Number(e.target.value) : null)}><option value="">None</option>{(encounters ?? []).map((x) => <option key={x.id} value={x.id!}>{x.name}</option>)}</Select>}</Field>
          <Field label="Loot" className="col-span-2">{(id) => <Input id={id} value={loot} maxLength={500} onChange={(e) => setLoot(e.target.value)} />}</Field>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Checkbox checked={completed} onChange={setCompleted} label="Cleared" />
          <Button variant="primary" onClick={async () => {
            await saveRun.mutateAsync({ dungeonId: dungeon.id!, characterId: charId, encounterId: enc, runAt: new Date().toISOString(), durationS: mins == null ? null : Math.round(mins * 60), completed, loot: loot.trim(), notes: '', source: 'manual' });
            toast({ tone: 'success', title: 'Run logged' });
            setMins(null); setLoot(''); setEnc(null);
          }}><Plus /> Log run</Button>
        </div>
      </Card>
      {chart.length > 1 && (
        <ChartCard title="Clear times (last 20 timed runs)" table={{ columns: ['Run', 'Minutes'], rows: chart.map((c) => [c.run, c.minutes]) }}>
          <BarSeriesChart data={chart} x="run" series={[{ key: 'minutes', label: 'Minutes' }]} height={180} yFormat={(v) => `${v} min`} />
        </ChartCard>
      )}
      <Card className="max-h-72 overflow-y-auto">
        <CardTitle>Runs</CardTitle>
        <ul className="text-sm">
          {mine.length === 0 && <li className="text-muted">No runs yet.</li>}
          {mine.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-2 border-b border-line/50 py-1">
              <span className="min-w-0 truncate">{dateTime(x.runAt)} · {x.completed ? 'cleared' : 'failed'}{x.durationS != null && ` · ${duration(x.durationS * 1000)}`}{x.loot && ` · ${x.loot}`}</span>
              <IconButton label="Delete run" icon={Trash2} onClick={() => removeRun.mutate(x.id!)} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function DungeonDialog({ value, onClose, onSaved }: { value: Draft<Dungeon>; onClose: () => void; onSaved: (id: number) => void }) {
  const [d, setD] = useState(value);
  const save = useSave('dungeons');
  const set = <K extends keyof Draft<Dungeon>>(k: K, v: Draft<Dungeon>[K]) => setD({ ...d, [k]: v });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={d.id ? 'Edit dungeon' : 'Add dungeon'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!d.name.trim()} onClick={async () => { const r = await save.mutateAsync({ ...d, name: d.name.trim() }); onSaved(r.id!); onClose(); }}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={d.name} maxLength={100} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Difficulty">{(id) => <Input id={id} value={d.difficulty} maxLength={40} onChange={(e) => set('difficulty', e.target.value)} />}</Field>
        <Field label="Requirements">{(id) => <Input id={id} value={d.requirements} maxLength={200} onChange={(e) => set('requirements', e.target.value)} />}</Field>
        <Field label="Entries per day" hint="Empty = no daily limit tracked.">{(id) => <NumberInput id={id} allowEmpty value={d.dailyLimit} min={0} onChange={(v) => set('dailyLimit', v)} />}</Field>
        <Field label="Entries per week">{(id) => <NumberInput id={id} allowEmpty value={d.weeklyLimit} min={0} onChange={(v) => set('weeklyLimit', v)} />}</Field>
        <Field label="Bosses" className="sm:col-span-2">{(id) => <Input id={id} value={d.bosses} maxLength={300} onChange={(e) => set('bosses', e.target.value)} />}</Field>
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={d.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
