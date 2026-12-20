import { useMemo, useState } from 'react';
import { CheckCheck, Pencil, Plus, Star, Trash2, Trophy, Undo2, XCircle } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Checkbox, Field, Input, Select, Textarea, EmptyState, ProgressBar, IconButton, SourceBadge } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useList, useRemove, useSave, useSaveMany } from '@/hooks/data';
import { api } from '@/services/api';
import { confirmAction, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { pct } from '@/utils/format';
import { groupProgress } from '@/utils/calc';
import type { Collection } from '@/bindings/Collection';
import type { CollectionItem } from '@/bindings/CollectionItem';
import type { Draft } from '@/services/entities';
import { cn } from '@/utils/cn';

const CATS = ['cube', 'codex', 'appearance', 'title', 'mount', 'other'];

export default function CollectionsPage() {
  const { data: cols } = useList('collections');
  const { data: items } = useList('collectionItems');
  const removeCol = useRemove('collections');
  const saveItem = useSave('collectionItems');
  const removeItem = useRemove('collectionItems');
  const saveMany = useSaveMany('collectionItems');
  const [colId, setColId] = useState<number | 'all'>('all');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [undo, setUndo] = useState<{ label: string; before: CollectionItem[] } | null>(null);
  const [editCol, setEditCol] = useState<Draft<Collection> | null>(null);
  const [newItem, setNewItem] = useState('');
  const [itemRegion, setItemRegion] = useState('');

  const list = useMemo(() => (items ?? [])
    .filter((i) => colId === 'all' || i.collectionId === colId)
    .filter((i) => show === 'all' || (show === 'done' ? i.completed : !i.completed))
    .filter((i) => !q.trim() || [i.name, i.region, i.notes].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => Number(a.completed) - Number(b.completed) || a.name.localeCompare(b.name)), [items, colId, show, q]);
  const byCol = groupProgress(items ?? [], (i) => cols?.find((c) => c.id === i.collectionId)?.name ?? '', (i) => i.completed);
  const byRegion = groupProgress(colId === 'all' ? items ?? [] : (items ?? []).filter((i) => i.collectionId === colId), (i) => i.region, (i) => i.completed);
  const col = colId === 'all' ? null : cols?.find((c) => c.id === colId) ?? null;
  const selectedItems = list.filter((i) => picked.has(i.id!));

  async function bulk(label: string, change: Partial<CollectionItem>) {
    if (!selectedItems.length) return;
    const before = selectedItems.map((i) => ({ ...i }));
    await saveMany.mutateAsync(selectedItems.map((i) => ({ ...i, ...change })));
    setUndo({ label, before });
    toast({ tone: 'success', title: `${label}: ${before.length} item${before.length === 1 ? '' : 's'}`, body: 'Use Undo to put them back.' });
    if (change.completed) void api.notify('collection', 'Collection progress', `${before.length} item(s) marked complete.`, `bulk:${Date.now()}`).catch(() => {});
  }

  return (
    <div className="space-y-4">
      <PageHeader title={sections.collections.label} description="Cubes, codex pages and anything else you collect. Add items by hand; bulk-edit and undo are available." actions={<Button variant="primary" onClick={() => setEditCol({ name: '', category: 'cube', region: '', notes: '', source: 'manual' })}><Plus /> New collection</Button>} />
      {!cols?.length ? <EmptyState icon={Trophy} title="No collections yet" body="Create a collection, then add its items." /> : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {byCol.map((g) => (
              <Card key={g.group}><div className="flex justify-between text-sm"><span className="truncate">{g.group}</span><span className="tabular text-muted">{g.done}/{g.total}</span></div><ProgressBar className="mt-2" value={g.done} max={g.total || 1} label={`${g.group} progress`} tone="info" /></Card>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <Card>
              <div className="mb-3 flex flex-wrap items-end gap-3">
                <Field label="Collection" className="w-52">{(id) => <Select id={id} value={colId} onChange={(e) => { setColId(e.target.value === 'all' ? 'all' : Number(e.target.value)); setPicked(new Set()); }}><option value="all">All collections</option>{cols.map((c) => <option key={c.id} value={c.id!}>{c.name}</option>)}</Select>}</Field>
                <Field label="Search" className="w-48">{(id) => <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
                <Field label="Show" className="w-36">{(id) => <Select id={id} value={show} onChange={(e) => setShow(e.target.value)} options={[{ value: 'all', label: 'All' }, { value: 'todo', label: 'Missing' }, { value: 'done', label: 'Completed' }]} />}</Field>
                {col && <div className="ml-auto flex gap-1"><IconButton label="Edit collection" icon={Pencil} onClick={() => setEditCol(col)} /><IconButton label="Delete collection" icon={Trash2} onClick={async () => { if (await confirmAction({ title: `Delete “${col.name}”?`, body: 'All of its items are deleted too.', danger: true, confirmLabel: 'Delete' })) { removeCol.mutate(col.id!); setColId('all'); } }} /></div>}
              </div>
              <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-sm">
                <Checkbox checked={list.length > 0 && selectedItems.length === list.length} onChange={(v) => setPicked(v ? new Set(list.map((i) => i.id!)) : new Set())} label={`${selectedItems.length} selected`} />
                <Button size="sm" disabled={!selectedItems.length} onClick={() => bulk('Marked complete', { completed: true })}><CheckCheck /> Complete</Button>
                <Button size="sm" disabled={!selectedItems.length} onClick={() => bulk('Marked missing', { completed: false })}><XCircle /> Missing</Button>
                <Button size="sm" disabled={!selectedItems.length} onClick={() => bulk('Favourited', { favourite: true })}><Star /> Favourite</Button>
                <Button size="sm" variant="ghost" disabled={!undo || saveMany.isPending} onClick={async () => { if (!undo) return; await saveMany.mutateAsync(undo.before); toast({ tone: 'info', title: `Undid: ${undo.label}` }); setUndo(null); }}><Undo2 /> Undo{undo ? `: ${undo.label}` : ''}</Button>
              </div>
              {list.length === 0 ? <p className="py-6 text-center text-sm text-muted">No items here.</p> : (
                <ul className="max-h-[520px] divide-y divide-line/60 overflow-y-auto">
                  {list.map((i) => (
                    <li key={i.id} className={cn('flex items-center gap-2 py-1.5 text-sm', picked.has(i.id!) && 'bg-accent/5')}>
                      <input type="checkbox" aria-label={`Select ${i.name}`} className="size-4" checked={picked.has(i.id!)} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(i.id!)) n.delete(i.id!); else n.add(i.id!); return n; })} />
                      <Checkbox checked={i.completed} onChange={(v) => saveItem.mutate({ ...i, completed: v })} label={<span className={cn(i.completed && 'text-muted line-through')}>{i.name}</span>} className="flex-1" />
                      {i.favourite && <Star className="size-3.5 fill-accent text-accent" aria-label="Favourite" />}
                      <span className="w-28 truncate text-xs text-muted">{i.region}</span>
                      {colId === 'all' && <span className="w-28 truncate text-xs text-muted">{cols.find((c) => c.id === i.collectionId)?.name}</span>}
                      <SourceBadge source={i.source} />
                      <IconButton label={`Delete ${i.name}`} icon={Trash2} onClick={() => removeItem.mutate(i.id!)} />
                    </li>
                  ))}
                </ul>
              )}
              {col && (
                <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  const names = newItem.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 500);
                  if (!names.length) return;
                  saveMany.mutate(names.map((name) => ({ collectionId: col.id!, name, region: itemRegion.trim(), completed: false, favourite: false, markerId: null, notes: '', source: 'manual' })));
                  setNewItem('');
                }}>
                  <Textarea aria-label="New items, one per line" className="min-h-[38px] flex-1" rows={1} placeholder="Add items (one per line for many)" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
                  <Input aria-label="Region for new items" className="w-40" placeholder="Region (optional)" value={itemRegion} onChange={(e) => setItemRegion(e.target.value)} />
                  <Button type="submit" disabled={!newItem.trim()}><Plus /> Add</Button>
                </form>
              )}
            </Card>
            <Card>
              <CardTitle>By region</CardTitle>
              <ul className="space-y-2 text-sm">
                {byRegion.map((g) => <li key={g.group}><div className="flex justify-between"><span className="truncate">{g.group}</span><span className="tabular text-xs text-muted">{g.done}/{g.total} · {pct(g.pct)}</span></div><ProgressBar className="mt-1" value={g.done} max={g.total || 1} label={`${g.group} progress`} /></li>)}
              </ul>
            </Card>
          </div>
        </>
      )}
      {editCol && <CollectionDialog value={editCol} onClose={() => setEditCol(null)} onSaved={(id) => setColId(id)} />}
    </div>
  );
}

function CollectionDialog({ value, onClose, onSaved }: { value: Draft<Collection>; onClose: () => void; onSaved: (id: number) => void }) {
  const [c, setC] = useState(value);
  const save = useSave('collections');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={c.id ? 'Edit collection' : 'New collection'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!c.name.trim()} onClick={async () => { const r = await save.mutateAsync({ ...c, name: c.name.trim() }); onSaved(r.id!); onClose(); }}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={c.name} maxLength={100} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus />}</Field>
        <Field label="Type" hint="“cube” collections show on the dashboard.">{(id) => <Select id={id} value={c.category} onChange={(e) => setC({ ...c, category: e.target.value })} options={CATS.map((x) => ({ value: x, label: x }))} />}</Field>
        <Field label="Region">{(id) => <Input id={id} value={c.region} maxLength={80} onChange={(e) => setC({ ...c, region: e.target.value })} />}</Field>
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={c.notes} maxLength={2000} onChange={(e) => setC({ ...c, notes: e.target.value })} />}</Field>
      </div>
    </Dialog>
  );
}
