import { useMemo, useState } from 'react';
import { Calculator, PawPrint, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, NumberInput, Select, Textarea, EmptyState, ProgressBar, IconButton, SourceBadge, Stat, Notice } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useList, useRemove, useSave } from '@/hooks/data';
import { confirmAction } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime, duration, num, pct } from '@/utils/format';
import { observedRate, petPlan } from '@/utils/calc';
import type { Pet } from '@/bindings/Pet';
import type { Draft } from '@/services/entities';
import { cn } from '@/utils/cn';

const blank = (): Draft<Pet> => ({ name: '', rarity: '', category: '', acquisition: '', location: '', materials: '', owned: false, targetAttempts: null, attempts: 0, minutesSpent: 0, favourite: false, notes: '', source: 'manual' });

export default function PetsPage() {
  const { data: pets } = useList('pets');
  const save = useSave('pets');
  const remove = useRemove('pets');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Draft<Pet> | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const list = useMemo(() => (pets ?? [])
    .filter((p) => filter === 'all' || (filter === 'owned' ? p.owned : !p.owned))
    .filter((p) => !q.trim() || [p.name, p.category, p.location, p.acquisition].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => Number(b.favourite) - Number(a.favourite) || a.name.localeCompare(b.name)), [pets, filter, q]);
  const owned = (pets ?? []).filter((p) => p.owned).length;
  const sel = (pets ?? []).find((p) => p.id === selected) ?? null;
  return (
    <div className="space-y-4">
      <PageHeader title={sections.pets.label} description="Track pets you own and the ones you are working towards. Success rates shown are from your own log only, never game drop rates." actions={<Button variant="primary" onClick={() => setEditing(blank())}><Plus /> Add pet</Button>} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><Stat label="Owned" value={`${owned} / ${pets?.length ?? 0}`} /><ProgressBar className="mt-2" value={owned} max={pets?.length || 1} label="Pets owned" tone="success" /></Card>
        <Card><Stat label="Attempts logged" value={num((pets ?? []).reduce((a, p) => a + p.attempts, 0))} /></Card>
        <Card><Stat label="Time logged" value={duration((pets ?? []).reduce((a, p) => a + p.minutesSpent, 0) * 60_000)} /></Card>
      </div>
      <Card className="flex flex-wrap items-end gap-3">
        <Field label="Search" className="w-56">{(id) => <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
        <Field label="Show" className="w-40">{(id) => <Select id={id} value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: 'all', label: 'All' }, { value: 'missing', label: 'Not owned' }, { value: 'owned', label: 'Owned' }]} />}</Field>
      </Card>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {list.length === 0 ? <EmptyState icon={PawPrint} title={pets?.length ? 'Nothing matches' : 'No pets yet'} body="Add pets by hand with what you know about them." /> : (
            <ul className="grid gap-2 md:grid-cols-2">
              {list.map((p) => (
                <li key={p.id}>
                  <button onClick={() => setSelected(p.id!)} aria-pressed={selected === p.id} className={cn('w-full rounded-lg border bg-card p-3 text-left hover:bg-hover', selected === p.id ? 'border-accent' : 'border-line')}>
                    <div className="flex items-center gap-2">
                      {p.favourite && <Star className="size-4 fill-accent text-accent" aria-label="Favourite" />}
                      <span className="flex-1 truncate font-medium">{p.name}</span>
                      <Badge tone={p.owned ? 'success' : 'neutral'}>{p.owned ? 'Owned' : 'Wanted'}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{[p.rarity, p.category, p.location].filter(Boolean).join(' · ') || 'No details'}</p>
                    {p.targetAttempts ? <ProgressBar className="mt-2" value={Math.min(p.attempts, p.targetAttempts)} max={p.targetAttempts} label={`${p.name} attempts`} /> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-4">
          {sel && <PetDetail pet={sel} onEdit={() => setEditing(sel)} onDelete={async () => { if (await confirmAction({ title: `Delete ${sel.name}?`, body: 'Its attempt log is deleted too.', danger: true, confirmLabel: 'Delete' })) { remove.mutate(sel.id!); setSelected(null); } }} onToggle={(patch) => save.mutate({ ...sel, ...patch })} />}
          <PlanCalculator />
        </div>
      </div>
      {editing && <PetDialog value={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PetDetail({ pet, onEdit, onDelete, onToggle }: { pet: Pet; onEdit: () => void; onDelete: () => void; onToggle: (p: Partial<Pet>) => void }) {
  const { data: log } = useList('petAttempts', { parentId: pet.id! });
  const saveLog = useSave('petAttempts');
  const savePet = useSave('pets');
  const removeLog = useRemove('petAttempts');
  const [attempts, setAttempts] = useState<number | null>(1);
  const [minutes, setMinutes] = useState<number | null>(0);
  const [success, setSuccess] = useState(false);
  const rate = observedRate(log ?? []);
  async function addLog() {
    const a = Math.max(0, Math.floor(attempts ?? 0)), m = Math.max(0, minutes ?? 0);
    if (a === 0 && m === 0) return;
    await saveLog.mutateAsync({ petId: pet.id!, attempts: a, minutes: m, success, notes: '', source: 'manual' });
    await savePet.mutateAsync({ ...pet, attempts: pet.attempts + a, minutesSpent: pet.minutesSpent + m, owned: pet.owned || success });
    setSuccess(false);
  }
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div><h2 className="font-display text-lg font-semibold">{pet.name}</h2><p className="text-xs text-muted">{pet.acquisition || 'How to get it: not noted'}</p></div>
        <div className="flex items-center"><SourceBadge source={pet.source} /><IconButton label="Favourite" icon={Star} className={pet.favourite ? 'text-accent' : ''} onClick={() => onToggle({ favourite: !pet.favourite })} /><IconButton label="Edit pet" icon={Pencil} onClick={onEdit} /><IconButton label="Delete pet" icon={Trash2} onClick={onDelete} /></div>
      </div>
      <Checkbox className="mt-2" checked={pet.owned} onChange={(v) => onToggle({ owned: v })} label="Owned" />
      {pet.materials && <p className="mt-2 text-sm"><span className="text-muted">Materials: </span>{pet.materials}</p>}
      {pet.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{pet.notes}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Attempts" value={num(pet.attempts)} sub={pet.targetAttempts ? `of ${num(pet.targetAttempts)} planned` : undefined} />
        <Stat label="Time" value={duration(pet.minutesSpent * 60_000)} />
        <Stat label="Your success rate" value={rate.rate == null ? '–' : pct(rate.rate, 2)} sub={`${rate.successes} in ${num(rate.attempts)} logged`} />
      </div>
      <p className="mt-1 text-[11px] text-muted">Observed from your log only. Small samples vary a lot; this is not the game’s drop rate.</p>
      <CardTitle className="mt-4">Log a session</CardTitle>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Attempts" className="w-24">{(id) => <NumberInput id={id} allowEmpty value={attempts} min={0} onChange={setAttempts} />}</Field>
        <Field label="Minutes" className="w-24">{(id) => <NumberInput id={id} allowEmpty value={minutes} min={0} onChange={setMinutes} />}</Field>
        <Checkbox className="mb-2" checked={success} onChange={setSuccess} label="Got it" />
        <Button onClick={addLog}><Plus /> Log</Button>
      </div>
      <ul className="mt-3 max-h-40 overflow-y-auto text-xs">
        {(log ?? []).map((l) => (
          <li key={l.id} className="flex items-center justify-between border-b border-line/50 py-1">
            <span>{dateTime(l.createdAt)} · {l.attempts} attempts · {l.minutes} min{l.success && ' · success'}</span>
            <IconButton label="Delete log entry" icon={Trash2} onClick={async () => {
              await removeLog.mutateAsync(l.id!);
              await savePet.mutateAsync({ ...pet, attempts: Math.max(0, pet.attempts - l.attempts), minutesSpent: Math.max(0, pet.minutesSpent - l.minutes) });
            }} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** "200 pets × 100 attempts each" planner. Every number comes from the user. */
function PlanCalculator() {
  const [pets, setPets] = useState<number | null>(200);
  const [each, setEach] = useState<number | null>(100);
  const [done, setDone] = useState<number | null>(0);
  const [mins, setMins] = useState<number | null>(0);
  const plan = petPlan(pets ?? 0, each ?? 0, done ?? 0, mins ?? 0);
  return (
    <Card>
      <CardTitle action={<Badge tone="warning">Estimate</Badge>}><span className="inline-flex items-center gap-1.5"><Calculator className="size-4" /> Grind planner</span></CardTitle>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Pets">{(id) => <NumberInput id={id} allowEmpty value={pets} min={0} onChange={setPets} />}</Field>
        <Field label="Attempts each">{(id) => <NumberInput id={id} allowEmpty value={each} min={0} onChange={setEach} />}</Field>
        <Field label="Attempts done">{(id) => <NumberInput id={id} allowEmpty value={done} min={0} onChange={setDone} />}</Field>
        <Field label="Minutes spent so far">{(id) => <NumberInput id={id} allowEmpty value={mins} min={0} onChange={setMins} />}</Field>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Total attempts" value={num(plan.totalRequired)} />
        <Stat label="Remaining" value={num(plan.remaining)} />
        <Stat label="Your pace" value={plan.attemptsPerMinute == null ? '–' : `${num(plan.attemptsPerMinute, 1)}/min`} />
        <Stat label="Time left at that pace" value={plan.etaMinutes == null ? '–' : duration(plan.etaMinutes * 60_000)} />
      </div>
      <ProgressBar className="mt-3" value={plan.progress} label="Planner progress" />
      <Notice className="mt-3" title="How this is worked out">Remaining = pets × attempts each − attempts done. Time left = remaining ÷ (attempts done ÷ minutes spent). It assumes you keep the same pace.</Notice>
    </Card>
  );
}

function PetDialog({ value, onClose }: { value: Draft<Pet>; onClose: () => void }) {
  const [p, setP] = useState(value);
  const save = useSave('pets');
  const set = <K extends keyof Draft<Pet>>(k: K, v: Draft<Pet>[K]) => setP({ ...p, [k]: v });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={p.id ? 'Edit pet' : 'Add pet'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!p.name.trim()} onClick={async () => { await save.mutateAsync({ ...p, name: p.name.trim() }); onClose(); }}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={p.name} maxLength={100} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Rarity">{(id) => <Input id={id} value={p.rarity} maxLength={40} onChange={(e) => set('rarity', e.target.value)} />}</Field>
        <Field label="Category">{(id) => <Input id={id} value={p.category} maxLength={40} onChange={(e) => set('category', e.target.value)} />}</Field>
        <Field label="How to get it">{(id) => <Input id={id} value={p.acquisition} maxLength={200} onChange={(e) => set('acquisition', e.target.value)} />}</Field>
        <Field label="Where">{(id) => <Input id={id} value={p.location} maxLength={120} onChange={(e) => set('location', e.target.value)} />}</Field>
        <Field label="Materials" className="sm:col-span-2">{(id) => <Input id={id} value={p.materials} maxLength={500} onChange={(e) => set('materials', e.target.value)} />}</Field>
        <Field label="Planned attempts" hint="Your own target, optional.">{(id) => <NumberInput id={id} allowEmpty value={p.targetAttempts} min={0} onChange={(v) => set('targetAttempts', v)} />}</Field>
        <Checkbox className="self-end pb-2" checked={p.owned} onChange={(v) => set('owned', v)} label="Owned" />
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={p.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
