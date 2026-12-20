import { useState } from 'react';
import { Bell, BellOff, Clock, Pencil, Plus, Skull, Star, Swords, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Field, Input, NumberInput, Select, Textarea, EmptyState, IconButton, Notice, SourceBadge, Tip } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useList, useNow, useRemove, useSave } from '@/hooks/data';
import { confirmAction, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { countdown, dateTime, duration, fromLocalInput, toLocalInput } from '@/utils/format';
import type { Boss } from '@/bindings/Boss';
import type { Draft } from '@/services/entities';
import { nextSpawn, observedInterval } from './spawn';
import { cn } from '@/utils/cn';

const blank = (): Draft<Boss> => ({ name: '', kind: 'world', region: '', location: '', requirements: '', respawnMinutes: null, scheduleNote: '', lootNotes: '', reliability: 'personal', favourite: false, notify: true, source: 'manual' });
const RELIABILITY = [{ value: 'personal', label: 'My own observation' }, { value: 'community', label: 'Community guide (unverified)' }, { value: 'official', label: 'Official announcement' }];

export default function BossesPage() {
  const { data: bosses } = useList('bosses');
  const { data: obs } = useList('bossObservations', { limit: 5000 });
  const save = useSave('bosses');
  const now = useNow(1000);
  const [editing, setEditing] = useState<Draft<Boss> | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const rows = (bosses ?? []).map((b) => ({ b, n: nextSpawn(b, (obs ?? []).filter((o) => o.bossId === b.id), now) }))
    .sort((x, y) => Number(y.b.favourite) - Number(x.b.favourite) || (x.n?.at ?? Infinity) - (y.n?.at ?? Infinity) || x.b.name.localeCompare(y.b.name));
  const sel = (bosses ?? []).find((b) => b.id === selected) ?? null;
  return (
    <div className="space-y-4">
      <PageHeader title={sections.bosses.label} description="Record when you see a boss spawn or die. Next spawns are estimates from your own records and the interval you enter." actions={<Button variant="primary" onClick={() => setEditing(blank())}><Plus /> Add boss</Button>} />
      <Notice title="Estimates are never confirmed spawns">No boss data comes from the game. A time is only marked “Official” when you set the source to an official announcement; everything else is labelled “Estimated”.</Notice>
      {!rows.length ? <EmptyState icon={Skull} title="No bosses yet" body="Add a boss, its respawn interval if you know it, then record defeats." /> : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <ul className="space-y-2">
            {rows.map(({ b, n }) => {
              const open = n && n.at <= now;
              return (
                <li key={b.id}>
                  <div role="button" tabIndex={0} onClick={() => setSelected(b.id!)} onKeyDown={(e) => e.key === 'Enter' && setSelected(b.id!)} aria-pressed={selected === b.id} className={cn('flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3 hover:bg-hover', selected === b.id ? 'border-accent' : 'border-line')}>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{b.favourite && '★ '}{b.name}</p>
                      <p className="text-xs text-muted">{[b.kind, b.region, b.location, b.respawnMinutes ? `every ${duration(b.respawnMinutes * 60_000)}` : 'interval unknown'].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="text-right">
                      {n ? (
                        <>
                          <p className={cn('tabular font-display text-lg font-semibold', open && 'text-success')}>{open ? (n.seenUp ? 'Seen up' : 'Window open') : countdown(new Date(n.at).toISOString(), now)}</p>
                          <p className="text-[11px] text-muted">{open ? `since ${dateTime(n.at)}` : dateTime(n.at)}</p>
                        </>
                      ) : <p className="text-xs text-muted">No estimate</p>}
                    </div>
                    <Badge tone={n?.confirmed ? 'success' : 'warning'}>{n?.confirmed ? 'Official' : 'Estimated'}</Badge>
                    <Tip label={b.notify ? 'Reminder on' : 'Reminder off'}>
                      <button aria-label={b.notify ? `Turn off reminder for ${b.name}` : `Turn on reminder for ${b.name}`} aria-pressed={b.notify} onClick={(e) => { e.stopPropagation(); save.mutate({ ...b, notify: !b.notify }); }} className="text-muted hover:text-fg">
                        {b.notify ? <Bell className="size-4" /> : <BellOff className="size-4" />}
                      </button>
                    </Tip>
                  </div>
                </li>
              );
            })}
          </ul>
          {sel ? <BossDetail boss={sel} onEdit={() => setEditing(sel)} onClose={() => setSelected(null)} /> : <Card className="text-sm text-muted">Select a boss to record sightings.</Card>}
        </div>
      )}
      {editing && <BossDialog value={editing} onClose={() => setEditing(null)} onSaved={setSelected} />}
    </div>
  );
}

function BossDetail({ boss, onEdit, onClose }: { boss: Boss; onEdit: () => void; onClose: () => void }) {
  const { data: obs } = useList('bossObservations', { parentId: boss.id! });
  const saveObs = useSave('bossObservations');
  const removeObs = useRemove('bossObservations');
  const save = useSave('bosses');
  const remove = useRemove('bosses');
  const [at, setAt] = useState(toLocalInput(new Date().toISOString()));
  const record = (kind: 'spawn' | 'defeat', when = new Date().toISOString()) =>
    saveObs.mutateAsync({ bossId: boss.id!, kind, observedAt: when, notes: '', source: 'manual' }).then(() => toast({ tone: 'success', title: `${boss.name}: ${kind} recorded` }));
  const hint = observedInterval(obs ?? []);
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div><h2 className="font-display text-lg font-semibold">{boss.name}</h2><p className="text-xs text-muted">{RELIABILITY.find((r) => r.value === boss.reliability)?.label}</p></div>
        <div className="flex items-center"><SourceBadge source={boss.source} /><IconButton label="Favourite" icon={Star} className={boss.favourite ? 'text-accent' : ''} onClick={() => save.mutate({ ...boss, favourite: !boss.favourite })} /><IconButton label="Edit boss" icon={Pencil} onClick={onEdit} /><IconButton label="Delete boss" icon={Trash2} onClick={async () => { if (await confirmAction({ title: `Delete ${boss.name}?`, body: 'Its sightings are deleted too.', danger: true, confirmLabel: 'Delete' })) { remove.mutate(boss.id!); onClose(); } }} /></div>
      </div>
      {boss.requirements && <p className="mt-2 text-sm"><span className="text-muted">Requirements: </span>{boss.requirements}</p>}
      {boss.scheduleNote && <p className="mt-1 text-sm"><span className="text-muted">Schedule: </span>{boss.scheduleNote}</p>}
      {boss.lootNotes && <p className="mt-1 text-sm"><span className="text-muted">Loot notes: </span>{boss.lootNotes}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={() => record('defeat')}><Swords /> Defeated now</Button>
        <Button size="sm" onClick={() => record('spawn')}><Skull /> Spawned now</Button>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Or at" className="w-52">{(id) => <Input id={id} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />}</Field>
        <Button size="sm" disabled={!fromLocalInput(at)} onClick={() => record('defeat', fromLocalInput(at)!)}>Defeat</Button>
        <Button size="sm" disabled={!fromLocalInput(at)} onClick={() => record('spawn', fromLocalInput(at)!)}>Spawn</Button>
      </div>
      {hint && (
        <p className="mt-3 text-xs text-muted">
          <Clock className="mr-1 inline size-3" />Average gap between your recorded spawns: {duration(hint.minutes * 60_000)} ({hint.samples} sample{hint.samples === 1 ? '' : 's'}).{' '}
          <button className="text-accent underline" onClick={() => save.mutate({ ...boss, respawnMinutes: Math.round(hint.minutes) })}>Use as interval</button>
        </p>
      )}
      <CardTitle className="mt-4">Sightings</CardTitle>
      <ul className="max-h-60 overflow-y-auto text-sm">
        {(obs ?? []).length === 0 && <li className="text-muted">None yet.</li>}
        {[...(obs ?? [])].sort((a, b) => b.observedAt.localeCompare(a.observedAt)).map((o) => (
          <li key={o.id} className="flex items-center justify-between border-b border-line/50 py-1">
            <span><Badge tone={o.kind === 'defeat' ? 'danger' : 'info'}>{o.kind}</Badge> {dateTime(o.observedAt)}</span>
            <IconButton label="Delete sighting" icon={Trash2} onClick={() => removeObs.mutate(o.id!)} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BossDialog({ value, onClose, onSaved }: { value: Draft<Boss>; onClose: () => void; onSaved: (id: number) => void }) {
  const [b, setB] = useState(value);
  const save = useSave('bosses');
  const set = <K extends keyof Draft<Boss>>(k: K, v: Draft<Boss>[K]) => setB({ ...b, [k]: v });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={b.id ? 'Edit boss' : 'Add boss'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!b.name.trim()} onClick={async () => { const r = await save.mutateAsync({ ...b, name: b.name.trim() }); onSaved(r.id!); onClose(); }}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={b.name} maxLength={100} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Type">{(id) => <Select id={id} value={b.kind} onChange={(e) => set('kind', e.target.value)} options={['world', 'regional', 'elite', 'dungeon', 'event'].map((x) => ({ value: x, label: x }))} />}</Field>
        <Field label="Region">{(id) => <Input id={id} value={b.region} maxLength={80} onChange={(e) => set('region', e.target.value)} />}</Field>
        <Field label="Location">{(id) => <Input id={id} value={b.location} maxLength={120} onChange={(e) => set('location', e.target.value)} />}</Field>
        <Field label="Respawn interval (minutes)" hint="Leave empty if unknown. No default is assumed.">{(id) => <NumberInput id={id} allowEmpty value={b.respawnMinutes} min={1} onChange={(v) => set('respawnMinutes', v == null ? null : Math.max(1, Math.round(v)))} />}</Field>
        <Field label="Where the interval comes from" className="sm:col-span-2">{(id) => <Select id={id} value={b.reliability} onChange={(e) => set('reliability', e.target.value)} options={RELIABILITY} />}</Field>
        <Field label="Requirements" className="sm:col-span-2">{(id) => <Input id={id} value={b.requirements} maxLength={300} onChange={(e) => set('requirements', e.target.value)} />}</Field>
        <Field label="Schedule note" className="sm:col-span-2">{(id) => <Input id={id} value={b.scheduleNote} maxLength={300} onChange={(e) => set('scheduleNote', e.target.value)} />}</Field>
        <Field label="Loot notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={b.lootNotes} maxLength={2000} onChange={(e) => set('lootNotes', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
