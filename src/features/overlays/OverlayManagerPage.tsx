import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Layers, Move, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Field, Input, NumberInput, Select, Switch, Notice, Kbd, IconButton } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { api } from '@/services/api';
import { isTauri } from '@/services/ipc';
import { keys, useSettings } from '@/hooks/data';
import { confirmAction, reportError, toast } from '@/stores/ui';
import { overlayKinds, sections } from '@/localisation/en';
import type { OverlayWidget } from '@/bindings/OverlayWidget';
import { cn } from '@/utils/cn';

const ACCEL: Record<string, string> = { dps: 'Ctrl Shift D', quests: 'Ctrl Shift Q', farming: 'Ctrl Shift F' };

export default function OverlayManagerPage() {
  const qc = useQueryClient();
  const { data: state } = useQuery({ queryKey: keys.overlay, queryFn: api.overlayState });
  const { data: profiles } = useQuery({ queryKey: ['overlay-profiles'], queryFn: api.overlayProfiles });
  const { data: monitors } = useQuery({ queryKey: ['monitors'], queryFn: api.overlayMonitors });
  const { data: settings } = useSettings();
  const [creating, setCreating] = useState<string | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.overlay });
    void qc.invalidateQueries({ queryKey: ['overlay-profiles'] });
    void qc.invalidateQueries({ queryKey: keys.settings });
  };
  const run = (f: () => Promise<unknown>, ok?: string) => f().then(() => { refresh(); if (ok) toast({ tone: 'success', title: ok }); }).catch((e) => reportError(e));
  const profile = profiles?.find((p) => p.name === state?.profile);
  const desktop = isTauri();

  return (
    <div className="space-y-4">
      <PageHeader
        title={sections.overlays.label}
        description="Small always-on-top windows that show this app’s information over the game. They never click, type, move or read anything in the game."
        actions={
          <>
            <Button variant={state?.editMode ? 'primary' : 'secondary'} aria-pressed={!!state?.editMode} disabled={!desktop} onClick={() => run(() => api.overlaySetEdit(!state?.editMode), state?.editMode ? 'Edit mode off' : 'Edit mode on: drag and resize overlays')}><Move /> Edit mode <Kbd>Ctrl Shift O</Kbd></Button>
            <Button disabled={!desktop} onClick={() => run(() => api.overlayHideAll())}><EyeOff /> Hide / restore all <Kbd>Ctrl Shift H</Kbd></Button>
          </>
        }
      />
      {!desktop && <Notice tone="warning" title="Overlays need the desktop app">The browser preview can edit overlay settings, but cannot open overlay windows.</Notice>}
      <Notice title="Before you use overlays in game">An overlay or read-only tool is not automatically allowed. Check the publisher’s current rules. Click-through overlays ignore the mouse; turn on edit mode to move or resize them.</Notice>

      <Card className="flex flex-wrap items-end gap-3">
        <Field label="Profile" className="w-56">{(id) => <Select id={id} value={state?.profile ?? settings?.activeOverlayProfile ?? ''} onChange={(e) => run(() => api.overlayApplyProfile(e.target.value), `Profile “${e.target.value}” applied`)}>{(profiles ?? []).map((p) => <option key={p.id}>{p.name}</option>)}</Select>}</Field>
        <Button onClick={() => setCreating('')}><Plus /> New profile</Button>
        <Button variant="ghost" onClick={async () => { if (state && await confirmAction({ title: `Reset “${state.profile}”?`, body: 'Positions, sizes and styles in this profile go back to their defaults.', confirmLabel: 'Reset' })) run(() => api.overlayResetProfile(state.profile), 'Profile reset'); }}><RotateCcw /> Reset profile</Button>
        {profile && !profile.builtin && <Button variant="ghost" onClick={async () => { if (await confirmAction({ title: `Delete “${profile.name}”?`, body: 'Built-in profiles are not affected.', danger: true, confirmLabel: 'Delete' })) run(() => api.overlayDeleteProfile(profile.name), 'Profile deleted'); }}><Trash2 /> Delete profile</Button>}
        {profile?.builtin && <Badge>Built-in</Badge>}
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(state?.widgets ?? []).map((w) => (
          <WidgetCard key={`${state!.profile}:${JSON.stringify(w)}`} w={w} open={state!.open.includes(w.kind)} monitors={monitors ?? []} desktop={desktop} onChanged={refresh} />
        ))}
      </div>

      <Dialog open={creating != null} onOpenChange={(o) => !o && setCreating(null)} title="New overlay profile" footer={<><Button onClick={() => setCreating(null)}>Cancel</Button><Button variant="primary" disabled={!creating?.trim()} onClick={() => { const n = creating!.trim().slice(0, 60); setCreating(null); run(async () => { await api.overlayCreateProfile(n, state?.profile); await api.overlayApplyProfile(n); }, `Profile “${n}” created`); }}>Create</Button></>}>
        <Field label="Name" hint={`Starts as a copy of “${state?.profile ?? ''}”.`}>{(id) => <Input id={id} value={creating ?? ''} maxLength={60} onChange={(e) => setCreating(e.target.value)} autoFocus />}</Field>
      </Dialog>
    </div>
  );
}

function WidgetCard({ w, open, monitors, desktop, onChanged }: { w: OverlayWidget; open: boolean; monitors: { name: string; primary: boolean }[]; desktop: boolean; onChanged: () => void }) {
  const [draft, setDraft] = useState(w);
  const dirty = JSON.stringify(draft) !== JSON.stringify(w);
  const valid = draft.width >= 120 && draft.width <= 2000 && draft.height >= 60 && draft.height <= 2000;
  const saveNow = (next: OverlayWidget) => api.overlaySaveWidget(next).then(onChanged).catch((e) => reportError(e, 'Overlay settings not saved'));
  const set = <K extends keyof OverlayWidget>(k: K, v: OverlayWidget[K]) => setDraft({ ...draft, [k]: v });
  return (
    <Card className={cn(open && 'border-accent/70')}>
      <CardTitle action={
        <div className="flex items-center gap-1">
          {open && <Badge tone="success">Open</Badge>}
          <Button size="sm" variant={open ? 'secondary' : 'primary'} disabled={!desktop} aria-label={`${open ? 'Hide' : 'Show'} ${overlayKinds[w.kind] ?? w.kind} overlay`} onClick={() => api.overlayToggle(w.kind, !open).then(onChanged).catch((e) => reportError(e))}>{open ? <EyeOff /> : <Eye />} {open ? 'Hide' : 'Show'}</Button>
        </div>
      }>
        <span className="inline-flex items-center gap-2"><Layers className="size-4 text-accent" />{overlayKinds[w.kind] ?? w.kind}{ACCEL[w.kind] && <Kbd>{ACCEL[w.kind]}</Kbd>}</span>
      </CardTitle>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Width">{(id) => <NumberInput id={id} value={draft.width} min={120} max={2000} onChange={(v) => set('width', v ?? 120)} />}</Field>
        <Field label="Height">{(id) => <NumberInput id={id} value={draft.height} min={60} max={2000} onChange={(v) => set('height', v ?? 60)} />}</Field>
        <Field label={`Opacity ${Math.round(draft.opacity * 100)}%`}>{(id) => <input id={id} type="range" min={0.2} max={1} step={0.05} value={draft.opacity} onChange={(e) => set('opacity', Number(e.target.value))} className="accent-[var(--nx-accent)]" />}</Field>
        <Field label={`Text ${Math.round(draft.fontScale * 100)}%`}>{(id) => <input id={id} type="range" min={0.6} max={2} step={0.05} value={draft.fontScale} onChange={(e) => set('fontScale', Number(e.target.value))} className="accent-[var(--nx-accent)]" />}</Field>
        <Field label="Accent colour">{(id) => <div className="flex items-center gap-2"><Input id={id} type="color" className="h-9 w-14 p-1" value={draft.accent ?? '#D4AF37'} onChange={(e) => set('accent', e.target.value.toUpperCase())} />{draft.accent && <Button size="sm" variant="ghost" onClick={() => set('accent', null)}>Theme</Button>}</div>}</Field>
        <Field label="Monitor">{(id) => <Select id={id} disabled={!desktop || monitors.length < 2} defaultValue="" onChange={(e) => { if (e.target.value !== '') api.overlayMoveToMonitor(w.kind, Number(e.target.value)).then(onChanged).catch((err) => reportError(err)); }}><option value="">{monitors.length < 2 ? 'Only one monitor' : 'Move to…'}</option>{monitors.map((m, i) => <option key={i} value={i}>{m.name || `Monitor ${i + 1}`}{m.primary ? ' (primary)' : ''}</option>)}</Select>}</Field>
      </div>
      <div className="mt-2">
        <Switch checked={draft.compact} onCheckedChange={(v) => set('compact', v)} label="Compact" />
        <Switch checked={draft.locked} onCheckedChange={(v) => set('locked', v)} label="Lock position" description="Stops the overlay from being dragged or resized, even in edit mode." />
        <Switch checked={draft.clickThrough} onCheckedChange={(v) => set('clickThrough', v)} label="Click-through" description="Mouse clicks pass to the window below, so the overlay cannot be dragged. Turn on edit mode to move it." />
      </div>
      <p className="mt-1 text-xs text-muted">Position: {w.x == null ? 'default' : `${Math.round(w.x)}, ${Math.round(w.y ?? 0)}`} (drag the overlay to move it)</p>
      <div className="mt-3 flex justify-end gap-2">
        <IconButton label="Undo changes" icon={RotateCcw} disabled={!dirty} onClick={() => setDraft(w)} />
        <Button size="sm" variant="primary" disabled={!dirty || !valid} onClick={() => saveNow(draft)}>Save</Button>
      </div>
    </Card>
  );
}
