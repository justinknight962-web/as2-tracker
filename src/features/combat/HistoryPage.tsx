import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, GitCompare, History, Star, Trash2, Upload } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, Select, Textarea, EmptyState, SourceBadge, Spinner, IconButton, Notice } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { DataTable, type Column } from '@/components/ui/table';
import { useList, useRemove, useSave, keys } from '@/hooks/data';
import { api } from '@/services/api';
import { pickOpen, pickSave } from '@/services/files';
import { confirmAction, reportError, toast, useUi } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime, duration, num, pct } from '@/utils/format';
import { delta } from '@/utils/calc';
import type { Encounter } from '@/bindings/Encounter';
import type { ImportPreview } from '@/bindings/ImportPreview';
import { MeterBars, SkillsTable, SummaryStats, TimelineChart, ActorDetail } from './components';
import { cn } from '@/utils/cn';

export default function HistoryPage() {
  const detail = useUi((s) => s.detail);
  if (detail?.startsWith('compare:')) {
    const [a, b] = detail.slice(8).split(',').map(Number);
    return <Compare a={a} b={b} />;
  }
  if (detail && Number.isFinite(Number(detail))) return <EncounterView id={Number(detail)} />;
  return <HistoryList />;
}

function HistoryList() {
  const { data, isLoading } = useList('encounters');
  const remove = useRemove('encounters');
  const save = useSave('encounters');
  const navigate = useUi((s) => s.navigate);
  const [q, setQ] = useState('');
  const [fav, setFav] = useState(false);
  const [provider, setProvider] = useState('all');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [preview, setPreview] = useState<{ path: string; p: ImportPreview } | null>(null);
  const [exportFmt, setExportFmt] = useState<'json' | 'csv' | 'summary-csv'>('json');

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter((e) =>
      (!fav || e.favourite) &&
      (provider === 'all' || (provider === 'demo' ? e.provider === 'demo' : provider === 'import' ? e.provider.startsWith('import') : e.provider !== 'demo' && !e.provider.startsWith('import'))) &&
      (!needle || [e.name, e.boss, e.dungeon, e.zone, e.tags, e.notes].some((x) => x.toLowerCase().includes(needle))));
  }, [data, q, fav, provider]);

  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = [...picked].filter((id) => (data ?? []).some((e) => e.id === id));

  async function importFile() {
    try {
      const path = await pickOpen('Import combat log', [{ name: 'AS2 Tracker combat file', extensions: ['json', 'csv'] }]);
      if (!path) return;
      setPreview({ path, p: await api.combatImportPreview(path) });
    } catch (e) {
      reportError(e, 'Could not read that file');
    }
  }

  async function exportPicked() {
    try {
      const ext = exportFmt === 'json' ? 'json' : 'csv';
      const path = await pickSave('Export fights', `as2-tracker-fights.${ext}`, [{ name: exportFmt.toUpperCase(), extensions: [ext] }]);
      if (!path) return;
      const n = await api.encountersExport(ids.length ? ids : rows.map((r) => r.id!), path, exportFmt);
      toast({ tone: 'success', title: `Exported ${n} fight${n === 1 ? '' : 's'}`, body: path });
    } catch (e) {
      reportError(e, 'Export failed');
    }
  }

  async function deletePicked() {
    if (!ids.length) return;
    if (!(await confirmAction({ title: `Delete ${ids.length} fight${ids.length === 1 ? '' : 's'}?`, body: 'Their events are deleted as well.', danger: true, confirmLabel: 'Delete' }))) return;
    for (const id of ids) await remove.mutateAsync(id);
    setPicked(new Set());
  }

  const cols: Column<Encounter>[] = [
    { key: 'pick', header: <span className="sr-only">Select</span>, width: '40px', cell: (e) => <input type="checkbox" aria-label={`Select ${e.name}`} className="size-4 accent-[var(--nx-accent)]" checked={picked.has(e.id!)} onClick={(ev) => ev.stopPropagation()} onChange={() => toggle(e.id!)} /> },
    { key: 'fav', header: <span className="sr-only">Favourite</span>, width: '40px', cell: (e) => <button aria-label={e.favourite ? 'Remove favourite' : 'Mark favourite'} aria-pressed={e.favourite} onClick={(ev) => { ev.stopPropagation(); save.mutate({ ...e, favourite: !e.favourite }); }}><Star className={cn('size-4', e.favourite ? 'fill-accent text-accent' : 'text-muted')} /></button> },
    { key: 'name', header: 'Fight', sort: (e) => e.name, width: 'minmax(180px,2fr)', cell: (e) => <span className="truncate">{e.name}</span> },
    { key: 'when', header: 'Started', sort: (e) => e.startedAt, width: 'minmax(140px,1fr)', cell: (e) => <span className="text-muted">{dateTime(e.startedAt)}</span> },
    { key: 'dur', header: 'Duration', sort: (e) => e.durationMs, align: 'right', width: '90px', cell: (e) => <span className="tabular">{duration(e.durationMs)}</span> },
    { key: 'party', header: 'Party DPS', sort: (e) => e.partyDps, align: 'right', width: '100px', cell: (e) => <span className="tabular">{num(e.partyDps)}</span> },
    { key: 'you', header: 'Your DPS', sort: (e) => e.personalDps, align: 'right', width: '100px', cell: (e) => <span className="tabular">{e.personalDps ? num(e.personalDps) : '–'}</span> },
    { key: 'src', header: 'Source', width: '150px', cell: (e) => <SourceBadge source={e.provider} /> },
  ];

  return (
    <div>
      <PageHeader
        title={sections.history.label}
        description="Fights saved from the meter or imported from files. Select two to compare."
        actions={
          <>
            <Button onClick={importFile}><Upload /> Import</Button>
            <Select aria-label="Export format" className="h-9 w-36" value={exportFmt} onChange={(e) => setExportFmt(e.target.value as typeof exportFmt)} options={[{ value: 'json', label: 'JSON (full)' }, { value: 'csv', label: 'CSV events' }, { value: 'summary-csv', label: 'CSV summary' }]} />
            <Button onClick={exportPicked} disabled={!rows.length}><Download /> Export {ids.length ? `${ids.length} selected` : 'shown'}</Button>
          </>
        }
      />
      <Card className="mb-3 flex flex-wrap items-end gap-3">
        <Field label="Search" className="w-64">{(id) => <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, boss, dungeon, tag, note" />}</Field>
        <Field label="Source" className="w-40">{(id) => <Select id={id} value={provider} onChange={(e) => setProvider(e.target.value)} options={[{ value: 'all', label: 'All' }, { value: 'demo', label: 'Demo' }, { value: 'import', label: 'Imported' }, { value: 'manual', label: 'Other' }]} />}</Field>
        <Checkbox className="mb-2" checked={fav} onChange={setFav} label="Favourites only" />
        <div className="ml-auto flex gap-2">
          <Button disabled={ids.length !== 2} onClick={() => navigate('history', `compare:${ids[0]},${ids[1]}`)}><GitCompare /> Compare</Button>
          <Button variant="ghost" disabled={!ids.length} onClick={deletePicked}><Trash2 /> Delete</Button>
        </div>
      </Card>
      {isLoading ? <Spinner /> : (
        <DataTable
          label="Saved fights"
          rows={rows}
          columns={cols}
          rowKey={(e) => e.id!}
          onRowClick={(e) => navigate('history', String(e.id))}
          selected={(e) => picked.has(e.id!)}
          initialSort={{ key: 'when', dir: 'desc' }}
          height={560}
          empty={<EmptyState icon={History} title={data?.length ? 'Nothing matches the filters' : 'No fights yet'} body="Save a fight from the Live DPS Meter, or import a JSON or CSV file in the AS2 Tracker format (see docs/API.md)." />}
        />
      )}
      {preview && <ImportDialog path={preview.path} preview={preview.p} onClose={() => setPreview(null)} />}
    </div>
  );
}

function ImportDialog({ path, preview, onClose }: { path: string; preview: ImportPreview; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const ok = preview.encounters.some((e) => e.events > 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Import preview" description={`${preview.fileName} · ${preview.format}`} wide footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!ok || busy} onClick={async () => {
          setBusy(true);
          try {
            const ids = await api.combatImportCommit(path);
            toast({ tone: 'success', title: `Imported ${ids.length} fight${ids.length === 1 ? '' : 's'}` });
            onClose();
          } catch (e) {
            reportError(e, 'Import failed');
          } finally {
            setBusy(false);
          }
        }}>Import {preview.encounters.length} fight{preview.encounters.length === 1 ? '' : 's'}</Button>
      </>
    }>
      <p className="mb-3 text-sm text-muted">{num(preview.totalEvents)} valid events, {num(preview.totalRejected)} rejected. Nothing is saved until you press Import. Imported fights are labelled “Imported”.</p>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted"><tr><th className="py-1">Fight</th><th className="text-right">Events</th><th className="text-right">Rejected</th><th className="text-right">Duplicates</th><th className="text-right">Actors</th><th className="text-right">Duration</th><th className="text-right">Damage</th></tr></thead>
        <tbody className="tabular">
          {preview.encounters.map((e, i) => (
            <tr key={i} className="border-t border-line/60 align-top">
              <td className="py-1">{e.name}{e.errors.length > 0 && <ul className="mt-1 text-xs text-warning">{e.errors.slice(0, 5).map((x, j) => <li key={j}>{x}</li>)}{e.errors.length > 5 && <li>…and {e.errors.length - 5} more</li>}</ul>}</td>
              <td className="text-right">{num(e.events)}</td><td className="text-right">{num(e.rejected)}</td><td className="text-right">{num(e.duplicates)}</td>
              <td className="text-right">{num(e.actors)}</td><td className="text-right">{duration(e.durationMs)}</td><td className="text-right">{num(e.totalDamage)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}

function EncounterView({ id }: { id: number }) {
  const navigate = useUi((s) => s.navigate);
  const { data, isLoading, error } = useQuery({ queryKey: keys.encounter(id), queryFn: () => api.encounterDetail(id) });
  const save = useSave('encounters');
  const [selected, setSelected] = useState<string | null>(null);
  const [edit, setEdit] = useState<Encounter | null>(null);
  if (isLoading) return <Spinner />;
  if (error || !data) return <EmptyState title="Fight not found" body="It may have been deleted." action={<Button onClick={() => navigate('history')}>Back to history</Button>} />;
  const { encounter: e, summary: s } = data;
  const actor = s.actors.find((a) => a.id === (selected ?? s.personalId)) ?? s.actors[0];
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={() => navigate('history')}><ArrowLeft /> All fights</Button>
      <PageHeader
        title={e.name}
        description={[dateTime(e.startedAt), e.boss, e.dungeon, e.zone].filter(Boolean).join(' · ')}
        badges={<><SourceBadge source={e.provider} /><Badge>Confidence: {e.confidence}</Badge></>}
        actions={
          <>
            <IconButton label={e.favourite ? 'Remove favourite' : 'Mark favourite'} icon={Star} onClick={() => save.mutate({ ...e, favourite: !e.favourite })} className={e.favourite ? 'text-accent' : ''} />
            <Button onClick={() => setEdit(e)}>Edit details</Button>
          </>
        }
      />
      {e.tags && <div className="flex flex-wrap gap-1">{e.tags.split(',').map((t) => t.trim()).filter(Boolean).map((t) => <Badge key={t} tone="accent">{t}</Badge>)}</div>}
      {e.notes && <Card className="whitespace-pre-wrap text-sm text-muted">{e.notes}</Card>}
      {s.eventCount === 0 && <Notice title="No event data stored for this fight">Only the summary row exists, so breakdowns are empty.</Notice>}
      <SummaryStats summary={s} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card><CardTitle>Meter</CardTitle><MeterBars summary={s} selected={actor?.id} onSelect={setSelected} /></Card>
        <Card><CardTitle>{actor?.name ?? 'Details'}</CardTitle>{actor ? <ActorDetail a={actor} /> : null}</Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardTitle>DPS over time</CardTitle>{s.timeline.length ? <TimelineChart summary={s} /> : <p className="py-8 text-center text-sm text-muted">No timeline.</p>}</Card>
        <Card><CardTitle>Skills · {actor?.name ?? '–'}</CardTitle><SkillsTable summary={s} actorId={actor?.id ?? null} /></Card>
      </div>
      {edit && (
        <Dialog open onOpenChange={(o) => !o && setEdit(null)} title="Edit fight details" footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" disabled={!edit.name.trim()} onClick={() => { save.mutate({ ...edit, name: edit.name.trim() }); setEdit(null); }}>Save</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2">{(i) => <Input id={i} value={edit.name} maxLength={120} onChange={(x) => setEdit({ ...edit, name: x.target.value })} />}</Field>
            <Field label="Boss">{(i) => <Input id={i} value={edit.boss} onChange={(x) => setEdit({ ...edit, boss: x.target.value })} />}</Field>
            <Field label="Dungeon">{(i) => <Input id={i} value={edit.dungeon} onChange={(x) => setEdit({ ...edit, dungeon: x.target.value })} />}</Field>
            <Field label="Zone">{(i) => <Input id={i} value={edit.zone} onChange={(x) => setEdit({ ...edit, zone: x.target.value })} />}</Field>
            <Field label="Tags" hint="Comma separated.">{(i) => <Input id={i} value={edit.tags} onChange={(x) => setEdit({ ...edit, tags: x.target.value })} />}</Field>
            <Field label="Notes" className="sm:col-span-2">{(i) => <Textarea id={i} value={edit.notes} maxLength={5000} onChange={(x) => setEdit({ ...edit, notes: x.target.value })} />}</Field>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Compare({ a, b }: { a: number; b: number }) {
  const navigate = useUi((s) => s.navigate);
  const qa = useQuery({ queryKey: keys.encounter(a), queryFn: () => api.encounterDetail(a) });
  const qb = useQuery({ queryKey: keys.encounter(b), queryFn: () => api.encounterDetail(b) });
  if (qa.isLoading || qb.isLoading) return <Spinner />;
  if (!qa.data || !qb.data) return <EmptyState title="One of the fights was not found" action={<Button onClick={() => navigate('history')}>Back</Button>} />;
  const [A, B] = [qa.data, qb.data];
  const meA = A.summary.actors.find((x) => x.id === A.summary.personalId);
  const meB = B.summary.actors.find((x) => x.id === B.summary.personalId);
  const rows: [string, number, number, (v: number) => string][] = [
    ['Party DPS', A.summary.partyDps, B.summary.partyDps, (v) => num(v)],
    ['Your DPS', meA?.dps ?? 0, meB?.dps ?? 0, (v) => num(v)],
    ['Your contribution', meA?.contribution ?? 0, meB?.contribution ?? 0, (v) => pct(v, 1)],
    ['Duration', A.summary.durationMs, B.summary.durationMs, (v) => duration(v)],
    ['Total damage', A.summary.totalDamage, B.summary.totalDamage, (v) => num(v)],
    ['Crit rate', A.summary.critRate, B.summary.critRate, (v) => pct(v, 1)],
    ['Peak DPS', A.summary.partyPeakDps, B.summary.partyPeakDps, (v) => num(v)],
  ];
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={() => navigate('history')}><ArrowLeft /> All fights</Button>
      <PageHeader title="Compare fights" description="Measured differences only. They do not explain why a fight went differently." />
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr><th className="px-4 py-2">Metric</th><th className="px-4 py-2">A · {A.encounter.name} <SourceBadge source={A.encounter.provider} /></th><th className="px-4 py-2">B · {B.encounter.name} <SourceBadge source={B.encounter.provider} /></th><th className="px-4 py-2 text-right">Change</th></tr>
          </thead>
          <tbody className="tabular">
            {rows.map(([k, x, y, f]) => {
              const d = delta(x, y);
              return (
                <tr key={k} className="border-t border-line/60">
                  <td className="px-4 py-1.5 text-muted">{k}</td><td className="px-4 py-1.5">{f(x)}</td><td className="px-4 py-1.5">{f(y)}</td>
                  <td className={cn('px-4 py-1.5 text-right', d.direction === 'up' ? 'text-success' : d.direction === 'down' ? 'text-danger' : 'text-muted')}>
                    {d.direction === 'same' ? 'same' : `${d.direction === 'up' ? '▲' : '▼'} ${d.pct == null ? f(Math.abs(d.diff)) : pct(Math.abs(d.pct), 1)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardTitle>A · DPS over time</CardTitle>{A.summary.timeline.length ? <TimelineChart summary={A.summary} height={200} /> : <p className="text-sm text-muted">No timeline.</p>}</Card>
        <Card><CardTitle>B · DPS over time</CardTitle>{B.summary.timeline.length ? <TimelineChart summary={B.summary} height={200} /> : <p className="text-sm text-muted">No timeline.</p>}</Card>
      </div>
    </div>
  );
}
