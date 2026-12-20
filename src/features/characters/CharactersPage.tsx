import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Check, Download, Pencil, Plus, Trash2, Upload, UserRound } from 'lucide-react';
import { PageHeader, Button, Card, Badge, Field, Input, NumberInput, Textarea, EmptyState, ProgressBar, Switch, SourceBadge, IconButton } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useActiveCharacter, useCharacters, useList, useRemove, useSave, useSettings, keys } from '@/hooks/data';
import { api } from '@/services/api';
import { pickOpen, pickSave } from '@/services/files';
import { confirmAction, reportError, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime, num } from '@/utils/format';
import type { Character } from '@/bindings/Character';
import type { Draft } from '@/services/entities';
import { cn } from '@/utils/cn';

const blank = (region: string, server: string): Draft<Character> => ({
  name: '', region, server, className: '', level: 1, faction: '', gearScore: null, kina: 0, color: '#D4AF37',
  profileUrl: null, notes: '', archived: false, sortOrder: 0, source: 'manual',
});

export default function CharactersPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: all } = useCharacters(true);
  const { data: settings } = useSettings();
  const { id: activeId, setActive } = useActiveCharacter();
  const [editing, setEditing] = useState<Draft<Character> | null>(null);
  const [statsFor, setStatsFor] = useState<Character | null>(null);
  const save = useSave('characters');
  const remove = useRemove('characters');
  const { data: overview } = useQuery({ queryKey: [...keys.tasks, 'overview'], queryFn: api.tasksOverview });
  const list = all.filter((c) => showArchived || !c.archived);

  async function del(c: Character) {
    const ok = await confirmAction({
      title: `Delete ${c.name}?`,
      body: 'This also deletes everything recorded for this character: stats, builds, quests, dungeon runs, farming sessions and trades. Fights are kept but no longer linked to it. To keep the records, archive the character instead. This cannot be undone except by restoring a backup.',
      danger: true, confirmLabel: 'Delete', typeToConfirm: c.name,
    });
    if (!ok) return;
    await remove.mutateAsync(c.id!);
    if (activeId === c.id) setActive(all.find((x) => x.id !== c.id && !x.archived)?.id ?? null);
    toast({ tone: 'success', title: `${c.name} deleted` });
  }

  async function exportChar(c: Character) {
    try {
      const path = await pickSave('Export character', `${c.name}.as2-tracker-character.json`, [{ name: 'AS2 Tracker character', extensions: ['json'] }]);
      if (!path) return;
      await api.characterExport(c.id!, path);
      toast({ tone: 'success', title: 'Character exported', body: path });
    } catch (e) {
      reportError(e, 'Export failed');
    }
  }

  async function importChar() {
    try {
      const path = await pickOpen('Import character', [{ name: 'AS2 Tracker character', extensions: ['json'] }]);
      if (!path) return;
      const id = await api.characterImport(path);
      toast({ tone: 'success', title: 'Character imported', body: `Added as character #${id}.` });
    } catch (e) {
      reportError(e, 'Import failed');
    }
  }

  return (
    <div>
      <PageHeader
        title={sections.characters.label}
        description="Every character you play on the same account, entered by hand. Switch the active character from the top bar or here."
        actions={
          <>
            <Button onClick={importChar}><Upload /> Import</Button>
            <Button variant="primary" onClick={() => setEditing(blank(settings?.region ?? 'global', settings?.server ?? ''))}><Plus /> Add character</Button>
          </>
        }
      />
      <div className="mb-3 w-64"><Switch checked={showArchived} onCheckedChange={setShowArchived} label="Show archived" /></div>
      {list.length === 0 ? (
        <EmptyState icon={UserRound} title="No characters yet" body="Add the characters you play. Task progress, quests, builds and fights can be kept per character." action={<Button variant="primary" onClick={() => setEditing(blank(settings?.region ?? 'global', settings?.server ?? ''))}><Plus /> Add character</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => {
            const prog = overview?.find((o) => o.characterId === c.id);
            const active = c.id === activeId;
            return (
              <Card key={c.id} className={cn('relative', active && 'border-accent', c.archived && 'opacity-70')}>
                <div className="absolute left-0 top-0 h-full w-1 rounded-l-lg" style={{ background: c.color }} aria-hidden />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-lg font-semibold">{c.name}</h2>
                    <p className="text-xs text-muted">{[c.className || 'Class not set', `Lv ${c.level}`, c.server || 'no server', c.region].join(' · ')}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {active && <Badge tone="accent"><Check /> Active</Badge>}
                    {c.archived && <Badge>Archived</Badge>}
                    <SourceBadge source={c.source} />
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">Gear score</dt><dd className="tabular">{num(c.gearScore)}</dd></div>
                  <div><dt className="text-muted">Kina</dt><dd className="tabular">{num(c.kina)}</dd></div>
                  <div><dt className="text-muted">Faction</dt><dd>{c.faction || '–'}</dd></div>
                </dl>
                {prog && (
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-muted"><span>Tasks this period</span><span className="tabular">{prog.done}/{prog.total}</span></div>
                    <ProgressBar className="mt-1" value={prog.done} max={prog.total || 1} label={`${c.name} task progress`} tone="success" />
                  </div>
                )}
                {c.notes && <p className="mt-2 line-clamp-2 text-xs text-muted">{c.notes}</p>}
                <div className="mt-3 flex flex-wrap gap-1">
                  {!active && !c.archived && <Button size="sm" variant="outline" onClick={() => setActive(c.id!)}>Set active</Button>}
                  <IconButton label="Edit" icon={Pencil} onClick={() => setEditing(c)} />
                  <Button size="sm" variant="ghost" onClick={() => setStatsFor(c)}>Stats</Button>
                  <IconButton label="Export" icon={Download} onClick={() => exportChar(c)} />
                  <IconButton label={c.archived ? 'Unarchive' : 'Archive'} icon={c.archived ? ArchiveRestore : Archive} onClick={() => save.mutate({ ...c, archived: !c.archived })} />
                  <IconButton label="Delete" icon={Trash2} onClick={() => del(c)} />
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {editing && <CharacterDialog value={editing} onClose={() => setEditing(null)} onSaved={(c) => { if (activeId == null) setActive(c.id!); }} />}
      {statsFor && <StatsDialog character={statsFor} onClose={() => setStatsFor(null)} />}
    </div>
  );
}

function CharacterDialog({ value, onClose, onSaved }: { value: Draft<Character>; onClose: () => void; onSaved: (c: Character) => void }) {
  const [c, setC] = useState(value);
  const save = useSave('characters');
  const urlBad = !!c.profileUrl && !/^https:\/\/\S+$/.test(c.profileUrl);
  const set = <K extends keyof Draft<Character>>(k: K, v: Draft<Character>[K]) => setC({ ...c, [k]: v });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={c.id ? `Edit ${value.name}` : 'Add character'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!c.name.trim() || urlBad || save.isPending} onClick={async () => {
            const saved = await save.mutateAsync({ ...c, name: c.name.trim(), profileUrl: c.profileUrl?.trim() || null });
            onSaved(saved);
            onClose();
          }}>Save</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" error={!c.name.trim() ? 'Required' : null}>{(id) => <Input id={id} value={c.name} maxLength={60} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Class">{(id) => <Input id={id} value={c.className} maxLength={40} onChange={(e) => set('className', e.target.value)} />}</Field>
        <Field label="Region">{(id) => <Input id={id} value={c.region} maxLength={40} onChange={(e) => set('region', e.target.value)} />}</Field>
        <Field label="Server" hint="Same server = shared server-wide tasks.">{(id) => <Input id={id} value={c.server} maxLength={60} onChange={(e) => set('server', e.target.value)} />}</Field>
        <Field label="Level">{(id) => <NumberInput id={id} value={c.level} min={1} onChange={(v) => set('level', Math.max(1, v ?? 1))} />}</Field>
        <Field label="Faction">{(id) => <Input id={id} value={c.faction} maxLength={40} onChange={(e) => set('faction', e.target.value)} />}</Field>
        <Field label="Gear score" hint="Optional, as shown in game.">{(id) => <NumberInput id={id} allowEmpty value={c.gearScore} min={0} onChange={(v) => set('gearScore', v)} />}</Field>
        <Field label="Kina">{(id) => <NumberInput id={id} value={c.kina} min={0} onChange={(v) => set('kina', Math.max(0, v ?? 0))} />}</Field>
        <Field label="Colour">{(id) => <Input id={id} type="color" className="h-9 p-1" value={c.color} onChange={(e) => set('color', e.target.value.toUpperCase())} />}</Field>
        <Field label="Profile link (https)" error={urlBad ? 'Must start with https://' : null} hint="Optional, e.g. a public profile page.">{(id) => <Input id={id} value={c.profileUrl ?? ''} onChange={(e) => set('profileUrl', e.target.value)} />}</Field>
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={c.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}

function StatsDialog({ character, onClose }: { character: Character; onClose: () => void }) {
  const { data: stats } = useList('characterStats', { parentId: character.id! });
  const save = useSave('characterStats');
  const remove = useRemove('characterStats');
  const [stat, setStat] = useState('');
  const [value, setValue] = useState<number | null>(null);
  const latest = new Map<string, number>();
  for (const s of [...(stats ?? [])].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))) latest.set(s.stat, s.value);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`${character.name}: stat snapshots`} description="Record stats as you see them in game to follow progress over time. Nothing is calculated from game formulas." wide>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Stat" className="w-56">{(id) => <Input id={id} value={stat} maxLength={40} list="stat-names" onChange={(e) => setStat(e.target.value)} placeholder="e.g. Attack" />}</Field>
        <Field label="Value" className="w-40">{(id) => <NumberInput id={id} allowEmpty value={value} onChange={setValue} />}</Field>
        <datalist id="stat-names">{[...latest.keys()].map((k) => <option key={k} value={k} />)}</datalist>
        <Button variant="primary" disabled={!stat.trim() || value == null} onClick={() => {
          save.mutate({ characterId: character.id!, stat: stat.trim(), value: value!, recordedAt: new Date().toISOString(), source: 'manual' });
          setValue(null);
        }}><Plus /> Record</Button>
      </div>
      {latest.size > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[...latest.entries()].map(([k, v]) => <Card key={k} className="p-2"><p className="text-xs text-muted">{k}</p><p className="tabular font-semibold">{num(v, 2)}</p></Card>)}
        </div>
      )}
      <ul className="mt-4 max-h-64 overflow-y-auto text-sm">
        {(stats ?? []).map((s) => (
          <li key={s.id} className="flex items-center justify-between border-b border-line/60 py-1">
            <span>{s.stat}: <span className="tabular">{num(s.value, 2)}</span></span>
            <span className="flex items-center gap-2 text-xs text-muted">{dateTime(s.recordedAt)}<IconButton label="Delete entry" icon={Trash2} onClick={() => remove.mutate(s.id!)} /></span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
