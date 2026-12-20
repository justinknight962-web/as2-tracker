import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CalendarCheck, Check, Minus, Pencil, Plus, RotateCcw, Trash2, Users } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Field, Input, NumberInput, Select, Textarea, EmptyState, ProgressBar, Switch, IconButton, Tabs, TabsList, TabsTrigger, TabsContent, SourceBadge, Notice } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useActiveCharacter, useList, useNow, useRemove, useResetState, useSave, useSaveMany, useTaskBoard, keys } from '@/hooks/data';
import { api } from '@/services/api';
import { confirmAction, reportError, toast, useUi } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { countdown, dateTime, duration } from '@/utils/format';
import type { DailyTask } from '@/bindings/DailyTask';
import type { TaskBoardRow } from '@/bindings/TaskBoardRow';
import type { Draft } from '@/services/entities';
import { cn } from '@/utils/cn';

const blankTask = (): Draft<DailyTask> => ({
  name: '', category: 'other', period: 'daily', intervalDays: 1, targetCount: 1, scope: 'character', priority: 2, estMinutes: null,
  enabled: true, sortOrder: 1000, verification: 'user', notes: '', source: 'manual',
});

const PERIODS = [{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'interval', label: 'Every N days' }, { value: 'once', label: 'Once' }];
const SCOPES = [{ value: 'character', label: 'Per character' }, { value: 'server', label: 'Shared on a server' }, { value: 'account', label: 'Shared across the account' }];

export default function TasksPage() {
  const { character, id } = useActiveCharacter();
  const navigate = useUi((s) => s.navigate);
  const { data: reset } = useResetState();
  const now = useNow(1000);
  return (
    <div>
      <PageHeader title={sections.tasks.label} description="Tick off repeatable tasks. Progress resets automatically on the schedule set in Settings > Resets." />
      {reset && (
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          <Card><p className="text-xs text-muted">Daily reset in</p><p className="tabular font-display text-2xl font-semibold">{countdown(reset.dailyNext, now)}</p><p className="text-xs text-muted">{dateTime(reset.dailyNext)}</p></Card>
          <Card><p className="text-xs text-muted">Weekly reset in</p><p className="tabular font-display text-2xl font-semibold">{countdown(reset.weeklyNext, now)}</p><p className="text-xs text-muted">{dateTime(reset.weeklyNext)}</p></Card>
          {reset.confirmed ? (
            <Card><p className="text-xs text-muted">Schedule</p><p className="text-sm">Confirmed by you · {reset.scheduleTimeZone}</p></Card>
          ) : (
            <Notice tone="warning" title="Reset schedule not confirmed">
              The times come from fan guides that disagree. <button className="text-accent underline" onClick={() => navigate('settings', 'resets')}>Check and confirm them</button>.
            </Notice>
          )}
        </div>
      )}
      <Tabs defaultValue="board">
        <TabsList>
          <TabsTrigger value="board">Checklist</TabsTrigger>
          <TabsTrigger value="overview">All characters</TabsTrigger>
          <TabsTrigger value="manage">Manage tasks</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="board">
          {character ? <Board characterId={id!} name={character.name} /> : <EmptyState icon={Users} title="No active character" body="Tasks are tracked per character." action={<Button variant="primary" onClick={() => navigate('characters')}>Add a character</Button>} />}
        </TabsContent>
        <TabsContent value="overview"><Overview /></TabsContent>
        <TabsContent value="manage"><Manage /></TabsContent>
        <TabsContent value="history"><History /></TabsContent>
      </Tabs>
    </div>
  );
}

function Board({ characterId, name }: { characterId: number; name: string }) {
  const { data: rows, isLoading } = useTaskBoard(characterId);
  const qc = useQueryClient();
  const setCount = async (r: TaskBoardRow, count: number) => {
    try {
      const updated = await api.tasksSetCount(r.task.id!, characterId, count);
      qc.setQueryData<TaskBoardRow[]>([...keys.tasks, 'board', characterId], (old) => old?.map((x) => (x.task.id === updated.task.id ? updated : x)));
      void qc.invalidateQueries({ queryKey: keys.tasks });
    } catch (e) {
      reportError(e);
    }
  };
  async function resetNow(includeShared: boolean) {
    const ok = await confirmAction({
      title: includeShared ? 'Reset all progress for this period?' : `Reset ${name}'s progress for this period?`,
      body: includeShared ? 'This also clears server- and account-wide tasks, which affects your other characters.' : 'Only per-character tasks are cleared. Shared tasks are kept.',
      danger: true, confirmLabel: 'Reset',
    });
    if (!ok) return;
    try {
      const n = await api.tasksReset(characterId, includeShared);
      void qc.invalidateQueries({ queryKey: keys.tasks });
      toast({ tone: 'success', title: `Cleared ${n} task${n === 1 ? '' : 's'}` });
    } catch (e) {
      reportError(e);
    }
  }
  if (isLoading) return null;
  const list = rows ?? [];
  if (!list.length) return <EmptyState icon={CalendarCheck} title="No tasks enabled" body="Add tasks in the Manage tab." />;
  const groups = [
    { label: 'Daily', rows: list.filter((r) => r.task.period === 'daily') },
    { label: 'Weekly', rows: list.filter((r) => r.task.period === 'weekly') },
    { label: 'Other', rows: list.filter((r) => r.task.period !== 'daily' && r.task.period !== 'weekly') },
  ].filter((g) => g.rows.length);
  const done = list.filter((r) => r.done).length;
  const minutesLeft = list.filter((r) => !r.done).reduce((a, r) => a + (r.task.estMinutes ?? 0), 0);
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4">
        <div className="min-w-48 flex-1">
          <div className="flex justify-between text-sm"><span>{name}</span><span className="tabular">{done} / {list.length}</span></div>
          <ProgressBar className="mt-1" value={done} max={list.length} label="Tasks done" tone="success" />
        </div>
        {minutesLeft > 0 && <span className="text-xs text-muted">About {duration(minutesLeft * 60_000)} left (your estimates)</span>}
        <Button size="sm" onClick={() => resetNow(false)}><RotateCcw /> Reset character</Button>
        <Button size="sm" variant="ghost" onClick={() => resetNow(true)}>Reset all incl. shared</Button>
      </Card>
      {groups.map((g) => (
        <Card key={g.label}>
          <CardTitle>{g.label}</CardTitle>
          <ul className="divide-y divide-line/60">
            {g.rows.map((r) => (
              <li key={r.task.id} className="flex flex-wrap items-center gap-3 py-2">
                <button
                  className={cn('flex size-6 shrink-0 items-center justify-center rounded border', r.done ? 'border-success bg-success text-bg' : 'border-line hover:border-accent')}
                  aria-label={r.done ? `Mark ${r.task.name} not done` : `Mark ${r.task.name} done`}
                  aria-pressed={r.done}
                  onClick={() => setCount(r, r.done ? 0 : r.task.targetCount)}
                >
                  {r.done && <Check className="size-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm', r.done && 'text-muted line-through')}>{r.task.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {r.task.scope !== 'character' && <Badge tone="info" title={r.sharedWith.length ? `Shared with ${r.sharedWith.join(', ')}` : undefined}>{r.task.scope === 'server' ? 'Server-wide' : 'Account-wide'}{r.sharedWith.length ? ` · ${r.sharedWith.length} other` : ''}</Badge>}
                    {r.task.verification === 'community' && <SourceBadge source="community" />}
                    {r.task.notes && <span className="truncate text-xs text-muted">{r.task.notes}</span>}
                  </div>
                </div>
                {r.task.targetCount > 1 && (
                  <div className="flex items-center gap-1">
                    <IconButton label={`Remove one from ${r.task.name}`} icon={Minus} disabled={r.count <= 0} onClick={() => setCount(r, r.count - 1)} />
                    <span className="tabular w-14 text-center text-sm" aria-live="polite">{r.count} / {r.task.targetCount}</span>
                    <IconButton label={`Add one to ${r.task.name}`} icon={Plus} disabled={r.count >= r.task.targetCount} onClick={() => setCount(r, r.count + 1)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function Overview() {
  const { data } = useQuery({ queryKey: [...keys.tasks, 'overview'], queryFn: api.tasksOverview });
  const { setActive } = useActiveCharacter();
  if (!data?.length) return <EmptyState title="No characters yet" />;
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {data.map((c) => (
        <Card key={c.characterId}>
          <div className="flex items-center justify-between"><h3 className="font-medium">{c.name}</h3><Button size="sm" variant="ghost" onClick={() => setActive(c.characterId)}>Open</Button></div>
          <div className="mt-2 space-y-2 text-xs">
            <div><div className="flex justify-between"><span className="text-muted">Daily</span><span className="tabular">{c.dailyDone}/{c.dailyTotal}</span></div><ProgressBar value={c.dailyDone} max={c.dailyTotal || 1} label={`${c.name} daily`} /></div>
            <div><div className="flex justify-between"><span className="text-muted">Weekly</span><span className="tabular">{c.weeklyDone}/{c.weeklyTotal}</span></div><ProgressBar value={c.weeklyDone} max={c.weeklyTotal || 1} label={`${c.name} weekly`} tone="info" /></div>
          </div>
        </Card>
      ))}
    </div>
  );
}

function Manage() {
  const { data: tasks } = useList('dailyTasks');
  const saveMany = useSaveMany('dailyTasks');
  const save = useSave('dailyTasks');
  const remove = useRemove('dailyTasks');
  const [editing, setEditing] = useState<Draft<DailyTask> | null>(null);
  const list = [...(tasks ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const swap = (i: number, j: number) => {
    const a = list[i], b = list[j];
    saveMany.mutate([{ ...a, sortOrder: b.sortOrder === a.sortOrder ? b.sortOrder + (j > i ? 1 : -1) : b.sortOrder }, { ...b, sortOrder: a.sortOrder }]);
  };
  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-2">
        <p className="text-sm text-muted">Tasks marked “Community, unverified” come from fan guides. Edit counts and sharing to match your game.</p>
        <Button variant="primary" onClick={() => setEditing({ ...blankTask(), sortOrder: (list.at(-1)?.sortOrder ?? 0) + 10 })}><Plus /> Add task</Button>
      </div>
      <Card className="p-0">
        <ul className="divide-y divide-line/60">
          {list.map((t, i) => (
            <li key={t.id} className={cn('flex flex-wrap items-center gap-3 px-4 py-2', !t.enabled && 'opacity-60')}>
              <div className="flex flex-col">
                <IconButton label={`Move ${t.name} up`} icon={ArrowUp} disabled={i === 0} onClick={() => swap(i, i - 1)} className="h-5" />
                <IconButton label={`Move ${t.name} down`} icon={ArrowDown} disabled={i === list.length - 1} onClick={() => swap(i, i + 1)} className="h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.name}</p>
                <p className="text-xs text-muted">{PERIODS.find((p) => p.value === t.period)?.label}{t.period === 'interval' ? ` (${t.intervalDays} d)` : ''} · target {t.targetCount} · {SCOPES.find((s) => s.value === t.scope)?.label}</p>
              </div>
              <SourceBadge source={t.verification === 'community' ? 'community' : 'manual'} />
              <Switch checked={t.enabled} onCheckedChange={(v) => save.mutate({ ...t, enabled: v })} label={<span className="sr-only">Enabled</span>} />
              <IconButton label={`Edit ${t.name}`} icon={Pencil} onClick={() => setEditing(t)} />
              <IconButton label={`Delete ${t.name}`} icon={Trash2} onClick={async () => {
                if (await confirmAction({ title: `Delete “${t.name}”?`, body: 'Its saved progress history is deleted too. Disable it instead to keep the history.', danger: true, confirmLabel: 'Delete' })) remove.mutate(t.id!);
              }} />
            </li>
          ))}
        </ul>
      </Card>
      {editing && <TaskDialog value={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TaskDialog({ value, onClose }: { value: Draft<DailyTask>; onClose: () => void }) {
  const [t, setT] = useState(value);
  const save = useSave('dailyTasks');
  const set = <K extends keyof Draft<DailyTask>>(k: K, v: Draft<DailyTask>[K]) => setT({ ...t, [k]: v });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.id ? 'Edit task' : 'Add task'} footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!t.name.trim() || t.targetCount < 1 || save.isPending} onClick={async () => {
          // Editing a community task makes it the user's own.
          await save.mutateAsync({ ...t, name: t.name.trim(), verification: t.id && value.verification === 'community' && JSON.stringify(t) !== JSON.stringify(value) ? 'user' : t.verification });
          onClose();
        }}>Save</Button>
      </>
    }>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={t.name} maxLength={80} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Repeats">{(id) => <Select id={id} value={t.period} onChange={(e) => set('period', e.target.value)} options={PERIODS} />}</Field>
        {t.period === 'interval' && <Field label="Every (days)">{(id) => <NumberInput id={id} value={t.intervalDays} min={1} max={365} onChange={(v) => set('intervalDays', Math.max(1, v ?? 1))} />}</Field>}
        <Field label="Times per period">{(id) => <NumberInput id={id} value={t.targetCount} min={1} max={999} onChange={(v) => set('targetCount', Math.max(1, v ?? 1))} />}</Field>
        <Field label="Progress is" hint="Shared tasks count once for every character on the server or account.">{(id) => <Select id={id} value={t.scope} onChange={(e) => set('scope', e.target.value)} options={SCOPES} />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={t.category} onChange={(e) => set('category', e.target.value)} options={['daily_quest', 'dungeon', 'event', 'pvp', 'crafting', 'gathering', 'other'].map((v) => ({ value: v, label: v.replace('_', ' ') }))} />}</Field>
        <Field label="Priority">{(id) => <Select id={id} value={t.priority} onChange={(e) => set('priority', Number(e.target.value))} options={[{ value: 1, label: 'Low' }, { value: 2, label: 'Normal' }, { value: 3, label: 'High' }]} />}</Field>
        <Field label="Estimated minutes" hint="Your own estimate.">{(id) => <NumberInput id={id} allowEmpty value={t.estMinutes} min={0} onChange={(v) => set('estMinutes', v)} />}</Field>
        <Field label="Notes" className="sm:col-span-2">{(id) => <Textarea id={id} value={t.notes} maxLength={1000} onChange={(e) => set('notes', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}

function History() {
  const [days, setDays] = useState(14);
  const { data } = useQuery({ queryKey: [...keys.tasks, 'history', days], queryFn: () => api.tasksHistory(days) });
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-muted">Show the last <Select className="h-8 w-24" value={days} onChange={(e) => setDays(Number(e.target.value))} options={[7, 14, 30, 90].map((d) => ({ value: d, label: `${d} days` }))} /></label>
      {!data?.length ? <EmptyState title="No history yet" body="Completed and partly done tasks appear here after you tick them." /> : (
        <Card className="p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="px-4 py-2">Task</th><th className="px-4 py-2">Period</th><th className="px-4 py-2">Progress</th><th className="px-4 py-2">Completed</th></tr></thead>
            <tbody>
              {data.map((h) => (
                <tr key={`${h.taskId}-${h.scopeKey}-${h.periodKey}`} className="border-t border-line/60">
                  <td className="px-4 py-1.5">{h.taskName}</td>
                  <td className="px-4 py-1.5 text-muted">{h.periodKey.startsWith('d:') || h.periodKey.startsWith('w:') ? dateTime(h.periodKey.slice(2), { dateOnly: true }) : h.periodKey}</td>
                  <td className="tabular px-4 py-1.5">{h.count}/{h.target}</td>
                  <td className="px-4 py-1.5 text-muted">{h.completedAt ? dateTime(h.completedAt) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
