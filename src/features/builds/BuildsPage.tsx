import { useState } from 'react';
import { Copy, Download, GitCompare, Pencil, Plus, Shield, Trash2, Upload } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, NumberInput, Select, Textarea, EmptyState, IconButton, Notice, SourceBadge, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useActiveCharacter, useCharacters, useList, useRemove, useSave, useSaveMany } from '@/hooks/data';
import { api } from '@/services/api';
import { pickOpen, pickSave } from '@/services/files';
import { confirmAction, reportError, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { num } from '@/utils/format';
import type { Build } from '@/bindings/Build';
import type { BuildItem } from '@/bindings/BuildItem';
import type { Draft } from '@/services/entities';
import { compareStats, parseStats, sumStats } from './stats';
import { cn } from '@/utils/cn';

const SLOTS = ['Main hand', 'Off hand', 'Head', 'Chest', 'Hands', 'Legs', 'Feet', 'Shoulders', 'Belt', 'Cape', 'Necklace', 'Earring 1', 'Earring 2', 'Ring 1', 'Ring 2', 'Other'];

export default function BuildsPage() {
  const { id: charId, character } = useActiveCharacter();
  const { data: builds } = useList('builds', charId != null ? { characterId: charId, includeShared: true } : {});
  const { data: items } = useList('buildItems');
  const remove = useRemove('builds');
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Draft<Build> | null>(null);
  const sel = (builds ?? []).find((b) => b.id === selected) ?? (builds ?? [])[0] ?? null;

  async function importBuild() {
    try {
      const path = await pickOpen('Import build', [{ name: 'AS2 Tracker build', extensions: ['json'] }]);
      if (!path) return;
      const id = await api.buildImport(path, charId);
      setSelected(id);
      toast({ tone: 'success', title: 'Build imported' });
    } catch (e) {
      reportError(e, 'Import failed');
    }
  }

  return (
    <div>
      <PageHeader
        title={sections.builds.label}
        description={`Plan gear and skills${character ? ` for ${character.name}` : ''}. Stat totals are simple sums of the numbers you type; no game formulas are applied.`}
        actions={<><Button onClick={importBuild}><Upload /> Import</Button><Button variant="primary" onClick={() => setEditing({ characterId: charId, name: '', className: character?.className ?? '', skills: '', notes: '', isActive: false, source: 'manual' })}><Plus /> New build</Button></>}
      />
      <Tabs defaultValue="edit">
        <TabsList><TabsTrigger value="edit">Builds</TabsTrigger><TabsTrigger value="compare">Compare</TabsTrigger></TabsList>
        <TabsContent value="edit">
          {!builds?.length ? <EmptyState icon={Shield} title="No builds yet" body="Create a build, then add gear per slot with the stats you see in game." /> : (
            <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
              <Card className="p-2">
                <ul>
                  {builds.map((b) => (
                    <li key={b.id}>
                      <button onClick={() => setSelected(b.id!)} aria-pressed={sel?.id === b.id} className={cn('flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-hover', sel?.id === b.id && 'bg-accent/10')}>
                        <span className="flex-1 truncate">{b.name}</span>
                        {b.isActive && <Badge tone="accent">Active</Badge>}
                        {b.characterId == null && <Badge>Shared</Badge>}
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
              {sel && <BuildEditor build={sel} items={(items ?? []).filter((i) => i.buildId === sel.id)} onEdit={() => setEditing(sel)} onDelete={async () => { if (await confirmAction({ title: `Delete build “${sel.name}”?`, body: 'Its gear list is deleted too.', danger: true, confirmLabel: 'Delete' })) { remove.mutate(sel.id!); setSelected(null); } }} onDuplicated={setSelected} />}
            </div>
          )}
        </TabsContent>
        <TabsContent value="compare"><Compare builds={builds ?? []} items={items ?? []} /></TabsContent>
      </Tabs>
      {editing && <BuildDialog value={editing} onClose={() => setEditing(null)} onSaved={setSelected} />}
    </div>
  );
}

function BuildEditor({ build, items, onEdit, onDelete, onDuplicated }: { build: Build; items: BuildItem[]; onEdit: () => void; onDelete: () => void; onDuplicated: (id: number) => void }) {
  const save = useSave('buildItems');
  const saveBuild = useSave('builds');
  const saveMany = useSaveMany('buildItems');
  const remove = useRemove('buildItems');
  const [item, setItem] = useState<Draft<BuildItem> | null>(null);
  const totals = sumStats(items.filter((i) => !i.planned).map((i) => i.stats));
  const planned = sumStats(items.map((i) => i.stats));

  async function exportBuild() {
    try {
      const path = await pickSave('Export build', `${build.name}.as2-tracker-build.json`, [{ name: 'AS2 Tracker build', extensions: ['json'] }]);
      if (!path) return;
      await api.buildExport(build.id!, path);
      toast({ tone: 'success', title: 'Build exported', body: path });
    } catch (e) {
      reportError(e, 'Export failed');
    }
  }
  async function duplicate() {
    const copy = await saveBuild.mutateAsync({ ...build, id: null, name: `${build.name} (copy)`.slice(0, 100), isActive: false });
    if (items.length) await saveMany.mutateAsync(items.map((i) => ({ ...i, id: null, buildId: copy.id! })));
    onDuplicated(copy.id!);
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1"><h2 className="font-display text-lg font-semibold">{build.name}</h2><p className="text-xs text-muted">{build.className || 'Class not set'}</p></div>
          <SourceBadge source={build.source} />
          {!build.isActive && <Button size="sm" onClick={() => saveBuild.mutate({ ...build, isActive: true })}>Mark active</Button>}
          <IconButton label="Edit build" icon={Pencil} onClick={onEdit} />
          <IconButton label="Duplicate build" icon={Copy} onClick={duplicate} />
          <IconButton label="Export build" icon={Download} onClick={exportBuild} />
          <IconButton label="Delete build" icon={Trash2} onClick={onDelete} />
        </div>
        {build.skills && <div className="mt-3"><p className="text-xs font-medium text-muted">Skills</p><p className="whitespace-pre-wrap text-sm">{build.skills}</p></div>}
        {build.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{build.notes}</p>}
      </Card>
      <Card>
        <CardTitle action={<Button size="sm" onClick={() => setItem({ buildId: build.id!, slot: SLOTS.find((s) => !items.some((i) => i.slot === s)) ?? 'Other', itemName: '', enhancement: 0, stats: '', planned: false, notes: '', source: 'manual' })}><Plus /> Add gear</Button>}>Gear</CardTitle>
        {items.length === 0 ? <p className="text-sm text-muted">No gear yet.</p> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1">Slot</th><th>Item</th><th className="text-right">+</th><th>Stats</th><th /></tr></thead>
            <tbody>
              {[...items].sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)).map((i) => (
                <tr key={i.id} className={cn('border-t border-line/60 align-top', i.planned && 'text-muted')}>
                  <td className="py-1.5 pr-2">{i.slot}{i.planned && <Badge className="ml-1" tone="info">planned</Badge>}</td>
                  <td className="py-1.5 pr-2">{i.itemName}</td>
                  <td className="tabular py-1.5 pr-2 text-right">{i.enhancement || ''}</td>
                  <td className="py-1.5 pr-2 text-xs">{i.stats.split('\n').filter(Boolean).join(' · ')}</td>
                  <td className="py-1 text-right whitespace-nowrap"><IconButton label={`Edit ${i.slot}`} icon={Pencil} onClick={() => setItem(i)} /><IconButton label={`Remove ${i.slot}`} icon={Trash2} onClick={() => remove.mutate(i.id!)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card>
        <CardTitle>Stat totals</CardTitle>
        {planned.size === 0 ? <p className="text-sm text-muted">Type stats on gear as “Attack: 120”, one per line.</p> : (
          <table className="w-full max-w-lg text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="py-1">Stat</th><th className="text-right">Equipped</th><th className="text-right">With planned</th></tr></thead>
            <tbody className="tabular">{[...planned.keys()].sort().map((k) => <tr key={k} className="border-t border-line/60"><td className="py-1">{k}</td><td className="text-right">{num(totals.get(k) ?? 0, 1)}</td><td className="text-right">{num(planned.get(k) ?? 0, 1)}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
      {item && (
        <Dialog open onOpenChange={(o) => !o && setItem(null)} title={item.id ? 'Edit gear' : 'Add gear'} footer={<><Button onClick={() => setItem(null)}>Cancel</Button><Button variant="primary" disabled={!item.slot.trim() || parseStats(item.stats).errors.length > 0} onClick={() => { save.mutate({ ...item, itemName: item.itemName.trim() }); setItem(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Slot">{(id) => <Select id={id} value={item.slot} onChange={(e) => setItem({ ...item, slot: e.target.value })} options={SLOTS.map((s) => ({ value: s, label: s }))} />}</Field>
            <Field label="Enhancement">{(id) => <NumberInput id={id} value={item.enhancement} min={0} max={99} onChange={(v) => setItem({ ...item, enhancement: Math.max(0, v ?? 0) })} />}</Field>
            <Field label="Item name" className="sm:col-span-2">{(id) => <Input id={id} value={item.itemName} maxLength={120} onChange={(e) => setItem({ ...item, itemName: e.target.value })} />}</Field>
            <Field label="Stats (one “Stat: value” per line)" className="sm:col-span-2" error={parseStats(item.stats).errors[0] ?? null}>{(id) => <Textarea id={id} rows={5} value={item.stats} maxLength={2000} onChange={(e) => setItem({ ...item, stats: e.target.value })} placeholder={'Attack: 120\nCrit: 3%'} />}</Field>
            <Checkbox checked={item.planned} onChange={(v) => setItem({ ...item, planned: v })} label="Planned (not equipped yet)" />
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Compare({ builds, items }: { builds: Build[]; items: BuildItem[] }) {
  const [a, setA] = useState<number | null>(builds[0]?.id ?? null);
  const [b, setB] = useState<number | null>(builds[1]?.id ?? null);
  const [withPlanned, setWithPlanned] = useState(true);
  if (builds.length < 2) return <EmptyState icon={GitCompare} title="Create two builds to compare them" />;
  const sum = (id: number | null) => sumStats(items.filter((i) => i.buildId === id && (withPlanned || !i.planned)).map((i) => i.stats));
  const rows = compareStats(sum(a), sum(b));
  const opts = builds.map((x) => ({ value: x.id!, label: x.name }));
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-end gap-3">
        <Field label="Build A" className="w-56">{(id) => <Select id={id} value={a ?? ''} onChange={(e) => setA(Number(e.target.value))} options={opts} />}</Field>
        <Field label="Build B" className="w-56">{(id) => <Select id={id} value={b ?? ''} onChange={(e) => setB(Number(e.target.value))} options={opts} />}</Field>
        <Checkbox className="mb-2" checked={withPlanned} onChange={setWithPlanned} label="Include planned gear" />
      </Card>
      <Notice title="What this shows">The sum of the stats typed on each build’s gear, and the difference. It does not say which build does more damage, because the game’s formulas are not public.</Notice>
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th className="px-4 py-2">Stat</th><th className="px-4 py-2 text-right">A</th><th className="px-4 py-2 text-right">B</th><th className="px-4 py-2 text-right">B − A</th></tr></thead>
          <tbody className="tabular">
            {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-4 text-center text-muted">No stats entered on these builds.</td></tr>}
            {rows.map((r) => <tr key={r.stat} className="border-t border-line/60"><td className="px-4 py-1.5">{r.stat}</td><td className="px-4 py-1.5 text-right">{num(r.a, 1)}</td><td className="px-4 py-1.5 text-right">{num(r.b, 1)}</td><td className={cn('px-4 py-1.5 text-right', r.diff > 0 ? 'text-success' : r.diff < 0 ? 'text-danger' : 'text-muted')}>{r.diff > 0 ? '+' : ''}{num(r.diff, 1)}</td></tr>)}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function BuildDialog({ value, onClose, onSaved }: { value: Draft<Build>; onClose: () => void; onSaved: (id: number) => void }) {
  const [b, setB] = useState(value);
  const save = useSave('builds');
  const { data: chars } = useCharacters();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={b.id ? 'Edit build' : 'New build'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!b.name.trim()} onClick={async () => { const r = await save.mutateAsync({ ...b, name: b.name.trim() }); onSaved(r.id!); onClose(); }}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={b.name} maxLength={100} onChange={(e) => setB({ ...b, name: e.target.value })} autoFocus />}</Field>
        <Field label="Class">{(id) => <Input id={id} value={b.className} maxLength={40} onChange={(e) => setB({ ...b, className: e.target.value })} />}</Field>
        <Field label="Character">{(id) => <Select id={id} value={b.characterId ?? ''} onChange={(e) => setB({ ...b, characterId: e.target.value ? Number(e.target.value) : null })}><option value="">Shared (no character)</option>{chars.map((c) => <option key={c.id} value={c.id!}>{c.name}</option>)}</Select>}</Field>
        <Field label="Skills" className="sm:col-span-2" hint="Free text: skill order, stigma choices, rotations.">{(id) => <Textarea id={id} rows={4} value={b.skills} maxLength={5000} onChange={(e) => setB({ ...b, skills: e.target.value })} />}</Field>
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={b.notes} maxLength={5000} onChange={(e) => setB({ ...b, notes: e.target.value })} />}</Field>
        <Checkbox checked={b.isActive} onChange={(v) => setB({ ...b, isActive: v })} label="Active build" />
      </div>
    </Dialog>
  );
}
