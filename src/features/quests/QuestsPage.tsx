import { useMemo, useState } from 'react';
import { BookOpen, Link2, MapPin, Pencil, Plus, Route, Star, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, NumberInput, Select, Textarea, EmptyState, ProgressBar, IconButton, SourceBadge, Tabs, TabsList, TabsTrigger, TabsContent, Notice } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useActiveCharacter, useList, useRemove, useSave } from '@/hooks/data';
import { confirmAction, useUi } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { num } from '@/utils/format';
import type { Quest } from '@/bindings/Quest';
import type { MapMarker } from '@/bindings/MapMarker';
import type { Draft } from '@/services/entities';
import { routeOrder } from './route';
import { cn } from '@/utils/cn';

export const QUEST_CATEGORIES = ['main', 'side', 'daily', 'weekly', 'regional', 'event', 'repeatable', 'hidden'];
export const QUEST_STATUS = ['locked', 'available', 'active', 'completed'];
const statusTone = { locked: 'neutral', available: 'info', active: 'accent', completed: 'success' } as const;

const blank = (characterId: number | null): Draft<Quest> => ({
  characterId, questCode: '', name: '', description: '', category: 'side', region: '', requiredLevel: null, prerequisiteId: null,
  startNpc: '', endNpc: '', rewards: '', expReward: null, kinaReward: null, status: 'available', repeatable: 'once', favourite: false,
  priority: 2, sourceRef: '', source: 'manual',
});

export default function QuestsPage() {
  const { id: charId, character } = useActiveCharacter();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const { data: quests } = useList('quests', scope === 'mine' && charId != null ? { characterId: charId, includeShared: true } : {});
  const { data: objectives } = useList('questObjectives');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('open');
  const [category, setCategory] = useState('all');
  const [region, setRegion] = useState('all');
  const [favOnly, setFavOnly] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Draft<Quest> | null>(null);
  const regions = [...new Set((quests ?? []).map((x) => x.region).filter(Boolean))].sort();

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (quests ?? [])
      .filter((x) => (status === 'all' ? true : status === 'open' ? x.status !== 'completed' : x.status === status))
      .filter((x) => category === 'all' || x.category === category)
      .filter((x) => region === 'all' || x.region === region)
      .filter((x) => !favOnly || x.favourite)
      .filter((x) => !needle || [x.name, x.questCode, x.description, x.startNpc, x.endNpc, x.rewards].some((v) => v.toLowerCase().includes(needle)))
      .sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.priority - a.priority || a.name.localeCompare(b.name));
  }, [quests, q, status, category, region, favOnly]);
  const sel = (quests ?? []).find((x) => x.id === selected) ?? null;
  const objCount = (id: number) => {
    const o = (objectives ?? []).filter((x) => x.questId === id);
    return { done: o.filter((x) => x.done).length, total: o.length };
  };
  const completed = (quests ?? []).filter((x) => x.status === 'completed').length;

  return (
    <div>
      <PageHeader
        title={sections.quests.label}
        description="Quests you add by hand or import. No quest data is bundled: AION 2 has no public quest database this app may use."
        actions={<Button variant="primary" onClick={() => setEditing(blank(charId))}><Plus /> Add quest</Button>}
      />
      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">Quests</TabsTrigger>
          <TabsTrigger value="route">Route</TabsTrigger>
        </TabsList>
        <TabsContent value="list">
          <Card className="mb-3 flex flex-wrap items-end gap-3">
            <Field label="Search" className="w-56">{(id) => <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, NPC, reward…" />}</Field>
            <Field label="Status" className="w-36">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: 'open', label: 'Not completed' }, { value: 'all', label: 'All' }, ...QUEST_STATUS.map((s) => ({ value: s, label: s }))]} />}</Field>
            <Field label="Category" className="w-36">{(id) => <Select id={id} value={category} onChange={(e) => setCategory(e.target.value)} options={[{ value: 'all', label: 'All' }, ...QUEST_CATEGORIES.map((s) => ({ value: s, label: s }))]} />}</Field>
            <Field label="Region" className="w-40">{(id) => <Select id={id} value={region} onChange={(e) => setRegion(e.target.value)} options={[{ value: 'all', label: 'All' }, ...regions.map((s) => ({ value: s, label: s }))]} />}</Field>
            <Field label="Showing" className="w-48">{(id) => <Select id={id} value={scope} onChange={(e) => setScope(e.target.value as 'mine' | 'all')} options={[{ value: 'mine', label: character ? `${character.name} + shared` : 'Shared' }, { value: 'all', label: 'All characters' }]} />}</Field>
            <Checkbox className="mb-2" checked={favOnly} onChange={setFavOnly} label="Favourites" />
            <span className="mb-2 ml-auto text-xs text-muted">{completed} of {quests?.length ?? 0} completed</span>
          </Card>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              {list.length === 0 ? (
                <EmptyState icon={BookOpen} title={quests?.length ? 'Nothing matches' : 'No quests yet'} body="Add the quests you are working on, with objectives you can tick off." action={<Button variant="primary" onClick={() => setEditing(blank(charId))}><Plus /> Add quest</Button>} />
              ) : (
                <ul className="space-y-2">
                  {list.map((x) => {
                    const o = objCount(x.id!);
                    return (
                      <li key={x.id}>
                        <button onClick={() => setSelected(x.id!)} aria-pressed={selected === x.id} className={cn('w-full rounded-lg border bg-card p-3 text-left hover:bg-hover', selected === x.id ? 'border-accent' : 'border-line')}>
                          <div className="flex items-center gap-2">
                            {x.favourite && <Star className="size-4 fill-accent text-accent" aria-label="Favourite" />}
                            <span className="min-w-0 flex-1 truncate font-medium">{x.name}</span>
                            <Badge tone={statusTone[x.status as keyof typeof statusTone] ?? 'neutral'}>{x.status}</Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted">{[x.category, x.region, x.requiredLevel ? `Lv ${x.requiredLevel}` : '', x.repeatable !== 'once' ? x.repeatable : ''].filter(Boolean).join(' · ')}</p>
                          {o.total > 0 && <ProgressBar className="mt-2" value={o.done} max={o.total} label={`${x.name} objectives`} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div>{sel ? <QuestDetail quest={sel} all={quests ?? []} onEdit={() => setEditing(sel)} onSelect={setSelected} /> : <Card className="text-sm text-muted">Select a quest to see its objectives.</Card>}</div>
          </div>
        </TabsContent>
        <TabsContent value="route"><RouteView quests={quests ?? []} /></TabsContent>
      </Tabs>
      {editing && <QuestDialog value={editing} quests={quests ?? []} onClose={() => setEditing(null)} onSaved={(id) => setSelected(id)} />}
    </div>
  );
}

function QuestDetail({ quest, all, onEdit, onSelect }: { quest: Quest; all: Quest[]; onEdit: () => void; onSelect: (id: number) => void }) {
  const { data: objectives } = useList('questObjectives', { parentId: quest.id! });
  const { data: markers } = useList('mapMarkers');
  const save = useSave('quests');
  const saveObj = useSave('questObjectives');
  const removeObj = useRemove('questObjectives');
  const remove = useRemove('quests');
  const navigate = useUi((s) => s.navigate);
  const [text, setText] = useState('');
  const chain: Quest[] = [];
  let cur = quest.prerequisiteId != null ? all.find((x) => x.id === quest.prerequisiteId) : undefined;
  const seen = new Set<number>();
  while (cur && !seen.has(cur.id!) && chain.length < 20) {
    seen.add(cur.id!);
    chain.unshift(cur);
    cur = cur.prerequisiteId != null ? all.find((x) => x.id === cur!.prerequisiteId) : undefined;
  }
  const next = all.filter((x) => x.prerequisiteId === quest.id);
  const obj = [...(objectives ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const allDone = obj.length > 0 && obj.every((o) => o.done);
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold">{quest.name}</h2>
          <p className="text-xs text-muted">{quest.questCode && `${quest.questCode} · `}{quest.startNpc && `From ${quest.startNpc}`}{quest.endNpc && ` → ${quest.endNpc}`}</p>
        </div>
        <div className="flex items-center gap-1">
          <SourceBadge source={quest.source} />
          <IconButton label={quest.favourite ? 'Remove favourite' : 'Favourite'} icon={Star} className={quest.favourite ? 'text-accent' : ''} onClick={() => save.mutate({ ...quest, favourite: !quest.favourite })} />
          <IconButton label="Edit quest" icon={Pencil} onClick={onEdit} />
          <IconButton label="Delete quest" icon={Trash2} onClick={async () => { if (await confirmAction({ title: `Delete “${quest.name}”?`, body: 'Its objectives are deleted too.', danger: true, confirmLabel: 'Delete' })) remove.mutate(quest.id!); }} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select aria-label="Quest status" className="h-8 w-36" value={quest.status} onChange={(e) => save.mutate({ ...quest, status: e.target.value })} options={QUEST_STATUS.map((s) => ({ value: s, label: s }))} />
        {allDone && quest.status !== 'completed' && <Button size="sm" variant="outline" onClick={() => save.mutate({ ...quest, status: 'completed' })}>All objectives done: mark completed</Button>}
      </div>
      {quest.description && <p className="mt-3 whitespace-pre-wrap text-sm text-muted">{quest.description}</p>}
      {(quest.rewards || quest.expReward != null || quest.kinaReward != null) && (
        <p className="mt-2 text-sm"><span className="text-muted">Rewards: </span>{[quest.rewards, quest.expReward != null ? `${num(quest.expReward)} EXP` : '', quest.kinaReward != null ? `${num(quest.kinaReward)} Kina` : ''].filter(Boolean).join(' · ')}</p>
      )}
      {(chain.length > 0 || next.length > 0) && (
        <div className="mt-3 text-sm">
          <p className="text-xs font-medium text-muted">Quest chain</p>
          <ol className="mt-1 flex flex-wrap items-center gap-1">
            {chain.map((c) => <li key={c.id}><button className="text-accent hover:underline" onClick={() => onSelect(c.id!)}>{c.name}</button> →</li>)}
            <li className="font-medium">{quest.name}</li>
            {next.map((c) => <li key={c.id}>→ <button className="text-accent hover:underline" onClick={() => onSelect(c.id!)}>{c.name}</button></li>)}
          </ol>
        </div>
      )}
      <CardTitle className="mt-4">Objectives</CardTitle>
      <ul className="space-y-1">
        {obj.map((o) => {
          const m = (markers ?? []).find((x) => x.id === o.markerId);
          return (
            <li key={o.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={o.done} onChange={(v) => saveObj.mutate({ ...o, done: v })} label={<span className={cn(o.done && 'text-muted line-through')}>{o.text}</span>} className="flex-1" />
              <Select aria-label={`Map marker for ${o.text}`} className="h-7 w-40 text-xs" value={o.markerId ?? ''} onChange={(e) => saveObj.mutate({ ...o, markerId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">No marker</option>
                {(markers ?? []).map((mk) => <option key={mk.id} value={mk.id!}>{mk.name}</option>)}
              </Select>
              {m && <IconButton label={`Show ${m.name} on the map`} icon={MapPin} onClick={() => navigate('map', `marker:${m.id}`)} />}
              <IconButton label={`Delete objective ${o.text}`} icon={Trash2} onClick={() => removeObj.mutate(o.id!)} />
            </li>
          );
        })}
      </ul>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; saveObj.mutate({ questId: quest.id!, text: text.trim(), done: false, markerId: null, sortOrder: (obj.at(-1)?.sortOrder ?? 0) + 1, source: 'manual' }); setText(''); }}>
        <Input aria-label="New objective" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Add an objective…" />
        <Button type="submit" disabled={!text.trim()}><Plus /> Add</Button>
      </form>
      {quest.sourceRef && <p className="mt-3 flex items-center gap-1 text-xs text-muted"><Link2 className="size-3" /> Source: {quest.sourceRef}</p>}
    </Card>
  );
}

function QuestDialog({ value, quests, onClose, onSaved }: { value: Draft<Quest>; quests: Quest[]; onClose: () => void; onSaved: (id: number) => void }) {
  const [x, setX] = useState(value);
  const save = useSave('quests');
  const set = <K extends keyof Draft<Quest>>(k: K, v: Draft<Quest>[K]) => setX({ ...x, [k]: v });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={x.id ? 'Edit quest' : 'Add quest'} wide footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!x.name.trim() || save.isPending} onClick={async () => { const r = await save.mutateAsync({ ...x, name: x.name.trim() }); onSaved(r.id!); onClose(); }}>Save</Button>
      </>
    }>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={x.name} maxLength={160} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Your reference / code" hint="Optional, any text.">{(id) => <Input id={id} value={x.questCode} maxLength={60} onChange={(e) => set('questCode', e.target.value)} />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={x.category} onChange={(e) => set('category', e.target.value)} options={QUEST_CATEGORIES.map((s) => ({ value: s, label: s }))} />}</Field>
        <Field label="Status">{(id) => <Select id={id} value={x.status} onChange={(e) => set('status', e.target.value)} options={QUEST_STATUS.map((s) => ({ value: s, label: s }))} />}</Field>
        <Field label="Repeats">{(id) => <Select id={id} value={x.repeatable} onChange={(e) => set('repeatable', e.target.value)} options={['once', 'daily', 'weekly'].map((s) => ({ value: s, label: s }))} />}</Field>
        <Field label="Region">{(id) => <Input id={id} value={x.region} maxLength={80} onChange={(e) => set('region', e.target.value)} />}</Field>
        <Field label="Required level">{(id) => <NumberInput id={id} allowEmpty value={x.requiredLevel} min={0} onChange={(v) => set('requiredLevel', v)} />}</Field>
        <Field label="Priority">{(id) => <Select id={id} value={x.priority} onChange={(e) => set('priority', Number(e.target.value))} options={[{ value: 1, label: 'Low' }, { value: 2, label: 'Normal' }, { value: 3, label: 'High' }]} />}</Field>
        <Field label="Start NPC">{(id) => <Input id={id} value={x.startNpc} maxLength={80} onChange={(e) => set('startNpc', e.target.value)} />}</Field>
        <Field label="End NPC">{(id) => <Input id={id} value={x.endNpc} maxLength={80} onChange={(e) => set('endNpc', e.target.value)} />}</Field>
        <Field label="Comes after">{(id) => <Select id={id} value={x.prerequisiteId ?? ''} onChange={(e) => set('prerequisiteId', e.target.value ? Number(e.target.value) : null)}><option value="">Nothing</option>{quests.filter((o) => o.id !== x.id).map((o) => <option key={o.id} value={o.id!}>{o.name}</option>)}</Select>}</Field>
        <Field label="Rewards (text)" className="sm:col-span-3">{(id) => <Input id={id} value={x.rewards} maxLength={500} onChange={(e) => set('rewards', e.target.value)} />}</Field>
        <Field label="EXP reward">{(id) => <NumberInput id={id} allowEmpty value={x.expReward} min={0} onChange={(v) => set('expReward', v)} />}</Field>
        <Field label="Kina reward">{(id) => <NumberInput id={id} allowEmpty value={x.kinaReward} min={0} onChange={(v) => set('kinaReward', v)} />}</Field>
        <Field label="Where you read it" hint="Optional note or link.">{(id) => <Input id={id} value={x.sourceRef} maxLength={300} onChange={(e) => set('sourceRef', e.target.value)} />}</Field>
        <Field label="Description" className="sm:col-span-3">{(id) => <Textarea id={id} value={x.description} maxLength={5000} onChange={(e) => set('description', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}

function RouteView({ quests }: { quests: Quest[] }) {
  const { data: markers } = useList('mapMarkers');
  const { data: regions } = useList('mapRegions');
  const { data: objectives } = useList('questObjectives');
  const navigate = useUi((s) => s.navigate);
  const active = new Set(quests.filter((q) => q.status === 'active').map((q) => q.id));
  const linked = new Set<number>();
  for (const o of objectives ?? []) if (active.has(o.questId) && !o.done && o.markerId != null) linked.add(o.markerId);
  for (const m of markers ?? []) if (m.questId != null && active.has(m.questId) && !m.completed) linked.add(m.id!);
  const stops = (markers ?? []).filter((m) => linked.has(m.id!));
  const byRegion = new Map<number, MapMarker[]>();
  for (const m of stops) byRegion.set(m.regionId, [...(byRegion.get(m.regionId) ?? []), m]);
  return (
    <div className="space-y-3">
      <Notice title="How the route is made">
        Markers linked to your active quests (and not completed) are ordered by straight-line distance on your own map image, starting from the first one. It does not know about terrain, flight paths or teleports.
      </Notice>
      {stops.length === 0 ? (
        <EmptyState icon={Route} title="No stops yet" body="Link quest objectives to map markers, and set the quests to active." />
      ) : (
        [...byRegion.entries()].map(([rid, ms]) => {
          const order = routeOrder(ms);
          return (
            <Card key={rid}>
              <CardTitle>{regions?.find((r) => r.id === rid)?.name ?? 'Map'}</CardTitle>
              <ol className="space-y-1 text-sm">
                {order.map((s, i) => (
                  <li key={s.marker.id} className="flex items-center gap-2">
                    <span className="tabular w-6 text-right text-muted">{i + 1}.</span>
                    <button className="text-accent hover:underline" onClick={() => navigate('map', `marker:${s.marker.id}`)}>{s.marker.name}</button>
                    <span className="text-xs text-muted">{s.marker.category}{i > 0 && ` · ${num(s.distance)} px from previous`}</span>
                  </li>
                ))}
              </ol>
            </Card>
          );
        })
      )}
    </div>
  );
}
