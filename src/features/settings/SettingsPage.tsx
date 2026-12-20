import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Bell, ClipboardCopy, Download, FileDown, RotateCcw, Save, ShieldCheck, Upload, Undo2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Field, Input, NumberInput, Select, Switch, Notice, Kbd, Stat, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { api } from '@/services/api';
import { isTauri } from '@/services/ipc';
import { pickOpen, pickSave } from '@/services/files';
import { keys, useSettings, useUpdateSettings } from '@/hooks/data';
import { confirmAction, reportError, toast, useUi } from '@/stores/ui';
import { DISCLAIMER, sections, shortcutActions, weekdays } from '@/localisation/en';
import { PRESETS, contrast, isHex, resolvePalette } from '@/utils/theme';
import { dateTime, duration, num } from '@/utils/format';
import type { AppSettings } from '@/bindings/AppSettings';
import type { BackupPreview } from '@/bindings/BackupPreview';
import { acceleratorFromEvent, findConflicts, prettyAccelerator } from './shortcuts';

const TABS = ['general', 'appearance', 'resets', 'notifications', 'shortcuts', 'combat', 'sources', 'data', 'performance', 'privacy', 'diagnostics', 'about'] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { general: 'General', appearance: 'Appearance', resets: 'Resets', notifications: 'Notifications', shortcuts: 'Shortcuts', combat: 'Combat', sources: 'Data sources', data: 'Data & backups', performance: 'Performance', privacy: 'Privacy', diagnostics: 'Diagnostics', about: 'About' };

export function validateSettings(s: AppSettings): string[] {
  const e: string[] = [];
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.reset.dailyTime)) e.push('Daily reset must be HH:MM (24-hour).');
  if (!isHex(s.theme.accent)) e.push('Accent colour must look like #D4AF37.');
  if (s.combat.idleTimeoutS < 2 || s.combat.idleTimeoutS > 600) e.push('Idle timeout must be 2–600 seconds.');
  for (const [k, v] of [['Rolling window', s.combat.rollingWindowS], ['Peak window', s.combat.peakWindowS], ['Active gap', s.combat.activeGapS]] as const) if (v < 1 || v > 120) e.push(`${k} must be 1–120 seconds.`);
  if (s.backupsToKeep < 1 || s.backupsToKeep > 100) e.push('Keep between 1 and 100 backups.');
  for (const [k, v] of [['Reset reminder', s.notifications.resetLeadMinutes], ['Boss reminder', s.notifications.bossLeadMinutes]] as const) if (v < 0 || v > 1440) e.push(`${k} must be 0–1440 minutes.`);
  if (findConflicts(s.shortcuts).length) e.push('Two shortcuts use the same keys.');
  return e;
}

export default function SettingsPage() {
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const detail = useUi((s) => s.detail);
  const navigate = useUi((s) => s.navigate);
  const tab: Tab = (TABS as readonly string[]).includes(detail ?? '') ? (detail as Tab) : 'general';
  const [draft, setDraft] = useState<AppSettings | null>(null);
  useEffect(() => { if (settings) setDraft(structuredClone(settings)); }, [settings]);
  if (!settings || !draft) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  const errors = validateSettings(draft);
  const set = (fn: (s: AppSettings) => AppSettings) => setDraft(fn(structuredClone(draft)));

  return (
    <div className="pb-20">
      <PageHeader title={sections.settings.label} description={sections.settings.description} />
      <Tabs value={tab} onValueChange={(v) => navigate('settings', v === 'general' ? null : v)}>
        <TabsList>{TABS.map((t) => <TabsTrigger key={t} value={t}>{LABEL[t]}</TabsTrigger>)}</TabsList>
        <TabsContent value="general"><General s={draft} set={set} /></TabsContent>
        <TabsContent value="appearance"><Appearance s={draft} set={set} /></TabsContent>
        <TabsContent value="resets"><Resets s={draft} set={set} /></TabsContent>
        <TabsContent value="notifications"><Notifications s={draft} set={set} /></TabsContent>
        <TabsContent value="shortcuts"><Shortcuts s={draft} set={set} /></TabsContent>
        <TabsContent value="combat"><Combat s={draft} set={set} /></TabsContent>
        <TabsContent value="sources"><Sources s={draft} set={set} /></TabsContent>
        <TabsContent value="data"><Data s={draft} set={set} /></TabsContent>
        <TabsContent value="performance"><Performance s={draft} set={set} /></TabsContent>
        <TabsContent value="privacy"><Privacy /></TabsContent>
        <TabsContent value="diagnostics"><Diagnostics /></TabsContent>
        <TabsContent value="about"><About /></TabsContent>
      </Tabs>
      {dirty && (
        <div className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-accent/60 bg-panel px-4 py-2 shadow-2xl" role="region" aria-label="Unsaved settings">
          <span className="text-sm">{errors.length ? <span className="text-danger">{errors[0]}</span> : 'You have unsaved changes.'}</span>
          <Button size="sm" variant="ghost" onClick={() => setDraft(structuredClone(settings))}><Undo2 /> Discard</Button>
          <Button size="sm" variant="primary" disabled={errors.length > 0 || update.isPending} onClick={() => update.mutate(draft, { onSuccess: () => toast({ tone: 'success', title: 'Settings saved' }) })}><Save /> Save</Button>
        </div>
      )}
    </div>
  );
}

type TabProps = { s: AppSettings; set: (fn: (s: AppSettings) => AppSettings) => void };

function useZones() {
  const { data } = useQuery({ queryKey: ['time-zones'], queryFn: api.timeZones, staleTime: Infinity });
  return useMemo(() => (data ?? ['UTC']).map((z) => ({ value: z, label: z })), [data]);
}

function General({ s, set }: TabProps) {
  const zones = useZones();
  return (
    <Card className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <Field label="Language" hint="English is the only language in this version.">{(id) => <Select id={id} value={s.language} onChange={(e) => set((x) => ({ ...x, language: e.target.value }))} options={[{ value: 'en', label: 'English' }]} />}</Field>
      <Field label="Region">{(id) => <Select id={id} value={s.region} onChange={(e) => set((x) => ({ ...x, region: e.target.value }))} options={[{ value: 'global', label: 'Global (NA / EU)' }, { value: 'kr', label: 'Korea' }, { value: 'tw', label: 'Taiwan' }, { value: 'other', label: 'Other' }]} />}</Field>
      <Field label="Default server" hint="Used for new characters.">{(id) => <Input id={id} value={s.server} maxLength={60} onChange={(e) => set((x) => ({ ...x, server: e.target.value }))} />}</Field>
      <Field label="Server time zone">{(id) => <Select id={id} value={s.serverTimeZone} onChange={(e) => set((x) => ({ ...x, serverTimeZone: e.target.value }))} options={zones} />}</Field>
      <Field label="Show times in">{(id) => <Select id={id} value={s.displayTimeZone} onChange={(e) => set((x) => ({ ...x, displayTimeZone: e.target.value }))} options={[{ value: 'system', label: 'This PC’s time zone' }, ...zones]} />}</Field>
      <Field label="Date format">{(id) => <Select id={id} value={s.dateFormat} onChange={(e) => set((x) => ({ ...x, dateFormat: e.target.value }))} options={[{ value: 'locale', label: 'System default' }, { value: 'iso', label: 'YYYY-MM-DD' }, { value: 'dmy', label: 'DD/MM/YYYY' }, { value: 'mdy', label: 'MM/DD/YYYY' }]} />}</Field>
      <Field label="Numbers">{(id) => <Select id={id} value={s.numberFormat} onChange={(e) => set((x) => ({ ...x, numberFormat: e.target.value }))} options={[{ value: 'locale', label: 'System default' }, { value: 'compact', label: 'Compact (1.2M)' }, { value: 'plain', label: 'Plain' }]} />}</Field>
      <div className="sm:col-span-2">
        <Switch checked={s.closeToTray} onCheckedChange={(v) => set((x) => ({ ...x, closeToTray: v }))} label="Keep running in the tray when the window is closed" description="Overlays and reminders keep working. Quit from the tray icon." />
      </div>
      <div className="sm:col-span-2"><RerunSetup /></div>
    </Card>
  );
}

function RerunSetup() {
  const update = useUpdateSettings();
  const { data } = useSettings();
  return <Button variant="ghost" size="sm" onClick={async () => { if (data && await confirmAction({ title: 'Run the setup again?', body: 'Your data is kept. You will go through the first-run steps again.', confirmLabel: 'Run setup' })) update.mutate({ ...data, onboarded: false }); }}>Run the setup again</Button>;
}

function Appearance({ s, set }: TabProps) {
  const p = resolvePalette(s.theme);
  const t = s.theme;
  const setT = (patch: Partial<AppSettings['theme']>) => set((x) => ({ ...x, theme: { ...x.theme, ...patch } }));
  return (
    <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card className="space-y-3">
        <CardTitle>Theme</CardTitle>
        <div className="grid grid-cols-2 gap-2">
          {[...Object.entries(PRESETS), ['custom', { label: 'Custom accent', palette: PRESETS.nexus.palette }] as const].map(([key, v]) => (
            <button key={key} onClick={() => setT({ preset: key })} aria-pressed={t.preset === key} className={`rounded-md border p-2 text-left text-sm ${t.preset === key ? 'border-accent bg-accent/10' : 'border-line hover:bg-hover'}`}>
              <span className="mb-1 flex gap-1" aria-hidden>{[v.palette.bg, v.palette.card, key === 'custom' ? t.accent : v.palette.accent, v.palette.text].map((c, i) => <span key={i} className="size-4 rounded-sm border border-line" style={{ background: c }} />)}</span>
              {v.label}
            </button>
          ))}
        </div>
        {t.preset === 'custom' && (
          <Field label="Accent colour" hint={`Adjusted for contrast if needed: shown as ${p.accent} (${contrast(p.accent, p.bg).toFixed(1)}:1 on the background).`}>
            {(id) => <div className="flex gap-2"><Input id={id} type="color" className="h-9 w-14 p-1" value={isHex(t.accent) ? t.accent : '#D4AF37'} onChange={(e) => setT({ accent: e.target.value.toUpperCase() })} /><Input aria-label="Accent hex" value={t.accent} maxLength={7} onChange={(e) => setT({ accent: e.target.value })} /></div>}
          </Field>
        )}
        <Field label={`Text size ${Math.round(t.fontScale * 100)}%`}>{(id) => <input id={id} type="range" min={0.75} max={1.75} step={0.05} value={t.fontScale} onChange={(e) => setT({ fontScale: Number(e.target.value) })} className="w-full accent-[var(--nx-accent)]" />}</Field>
        <Switch checked={t.compact} onCheckedChange={(v) => setT({ compact: v })} label="Compact layout" />
        <Switch checked={t.reducedMotion} onCheckedChange={(v) => setT({ reducedMotion: v })} label="Reduce motion" description="Turns off animations. Your system setting is also respected." />
        <Switch checked={t.colorblindCharts} onCheckedChange={(v) => setT({ colorblindCharts: v })} label="Colour-blind friendly charts" description="Adds line patterns so series do not rely on colour alone." />
      </Card>
      <Card style={{ background: p.card, color: p.text, borderColor: p.border }}>
        <CardTitle>Preview</CardTitle>
        <div className="space-y-2 rounded-md p-3" style={{ background: p.bg }}>
          <p style={{ color: p.text }}>Primary text</p>
          <p style={{ color: p.muted }} className="text-sm">Secondary text</p>
          <span className="inline-block rounded px-3 py-1 text-sm font-medium" style={{ background: p.accent, color: p.onAccent }}>Accent button</span>
          <div className="flex gap-2 text-xs"><span style={{ color: p.success }}>Success</span><span style={{ color: p.warning }}>Warning</span><span style={{ color: p.danger }}>Danger</span><span style={{ color: p.info }}>Info</span></div>
        </div>
        <p className="mt-2 text-xs" style={{ color: p.muted }}>Changes apply when you save.</p>
      </Card>
    </div>
  );
}

function Resets({ s, set }: TabProps) {
  const zones = useZones();
  const [mins, setMins] = useState<number | null>(null);
  const r = s.reset;
  const setR = (patch: Partial<AppSettings['reset']>) => set((x) => ({ ...x, reset: { ...x.reset, ...patch } }));
  return (
    <div className="max-w-3xl space-y-4">
      <Notice tone="warning" title="Reset times are not hard-coded">Fan sources disagree about when AION 2 resets (and it may differ by region). The default (daily 07:00 UTC, weekly Wednesday) is a community estimate. Check it in game and tick “Confirmed”.</Notice>
      <Card className="grid gap-4 sm:grid-cols-3">
        <Field label="Daily reset (HH:MM)">{(id) => <Input id={id} value={r.dailyTime} maxLength={5} onChange={(e) => setR({ dailyTime: e.target.value, confirmed: false })} />}</Field>
        <Field label="Weekly reset day">{(id) => <Select id={id} value={r.weeklyDay} onChange={(e) => setR({ weeklyDay: Number(e.target.value), confirmed: false })} options={weekdays.map((d, i) => ({ value: i + 1, label: d }))} />}</Field>
        <Field label="Time zone of the schedule" hint="Daylight saving is handled.">{(id) => <Select id={id} value={r.timeZone} onChange={(e) => setR({ timeZone: e.target.value, confirmed: false })} options={zones} />}</Field>
        <div className="sm:col-span-3"><Switch checked={r.confirmed} onCheckedChange={(v) => setR({ confirmed: v })} label="Confirmed: I checked this against the game" /></div>
      </Card>
      <Card>
        <CardTitle>Set from an in-game countdown</CardTitle>
        <p className="mb-2 text-sm text-muted">If the game shows “resets in 3h 20m”, enter the minutes and the daily time is worked out (rounded to 5 minutes).</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Minutes until daily reset" className="w-48">{(id) => <NumberInput id={id} allowEmpty value={mins} min={1} max={1440} onChange={setMins} />}</Field>
          <Button disabled={!mins} onClick={() => api.resetFromCountdown(mins!, r.timeZone).then((t) => { setR({ dailyTime: t }); toast({ tone: 'info', title: `Daily reset set to ${t} ${r.timeZone}`, body: 'Save to keep it.' }); }).catch((e) => reportError(e))}>Work it out</Button>
        </div>
      </Card>
    </div>
  );
}

function Notifications({ s, set }: TabProps) {
  const n = s.notifications;
  const setN = (patch: Partial<AppSettings['notifications']>) => set((x) => ({ ...x, notifications: { ...x.notifications, ...patch } }));
  return (
    <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card>
        <CardTitle>Delivery</CardTitle>
        <Switch checked={n.desktop} onCheckedChange={(v) => setN({ desktop: v })} label="Windows notifications" description="Shown by Windows. Always also kept in the in-app notification centre." />
        <Switch checked={n.sound} onCheckedChange={(v) => setN({ sound: v })} label="Play a sound" />
        <Switch checked={n.doNotDisturb} onCheckedChange={(v) => setN({ doNotDisturb: v })} label="Do not disturb" description="Keeps notifications in the centre without pop-ups or sound." />
        <Button className="mt-2" size="sm" onClick={() => api.testNotification().then(() => toast({ tone: 'success', title: 'Test notification sent' })).catch((e) => reportError(e))}><Bell /> Send a test</Button>
        <p className="mt-2 text-xs text-muted">The same reminder is never sent twice.</p>
      </Card>
      <Card>
        <CardTitle>What to notify</CardTitle>
        <Switch checked={n.dailyReset} onCheckedChange={(v) => setN({ dailyReset: v })} label="Daily reset" />
        <Switch checked={n.weeklyReset} onCheckedChange={(v) => setN({ weeklyReset: v })} label="Weekly reset" />
        <Field label="Minutes before a reset">{(id) => <NumberInput id={id} value={n.resetLeadMinutes} min={0} max={1440} onChange={(v) => setN({ resetLeadMinutes: v ?? 0 })} />}</Field>
        <Switch checked={n.bosses} onCheckedChange={(v) => setN({ bosses: v })} label="Boss timers (estimated)" description="Only bosses with reminders turned on." />
        <Field label="Minutes before a boss">{(id) => <NumberInput id={id} value={n.bossLeadMinutes} min={0} max={1440} onChange={(v) => setN({ bossLeadMinutes: v ?? 0 })} />}</Field>
        <Switch checked={n.dungeons} onCheckedChange={(v) => setN({ dungeons: v })} label="Dungeon entries left before reset" />
        <Switch checked={n.farmingGoals} onCheckedChange={(v) => setN({ farmingGoals: v })} label="Farming goal reached" />
        <Switch checked={n.collections} onCheckedChange={(v) => setN({ collections: v })} label="Collection progress" />
        <Switch checked={n.updates} onCheckedChange={(v) => setN({ updates: v })} label="App updates" description="No update check exists yet, so nothing is sent." disabled />
      </Card>
    </div>
  );
}

function Shortcuts({ s, set }: TabProps) {
  const { data: status } = useQuery({ queryKey: ['shortcut-status', s.shortcuts], queryFn: api.shortcutStatus });
  const [recording, setRecording] = useState<string | null>(null);
  const conflicts = findConflicts(s.shortcuts);
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.key === 'Escape') return setRecording(null);
      const acc = acceleratorFromEvent(e);
      if (!acc) return;
      set((x) => ({ ...x, shortcuts: x.shortcuts.map((b) => (b.action === recording ? { ...b, accelerator: acc } : b)) }));
      setRecording(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, set]);
  return (
    <div className="max-w-3xl space-y-4">
      <Notice title="Shortcuts only control this app">They show, hide or reset this app’s own windows. They never send keys or clicks to the game.</Notice>
      <Card>
        <Switch checked={s.shortcutsEnabled} onCheckedChange={(v) => set((x) => ({ ...x, shortcutsEnabled: v }))} label="Enable global shortcuts" description="They work while the game has focus. Turn off if they clash with other programs." />
        <ul className="mt-3 divide-y divide-line/60">
          {s.shortcuts.map((b) => {
            const st = status?.find((x) => x.action === b.action);
            const clash = conflicts.includes(b.action);
            return (
              <li key={b.action} className="flex flex-wrap items-center gap-3 py-2">
                <span className="min-w-56 flex-1 text-sm">{shortcutActions[b.action] ?? b.action}</span>
                <Kbd>{prettyAccelerator(b.accelerator)}</Kbd>
                {clash && <Badge tone="danger">Same keys as another</Badge>}
                {!clash && st?.error && b.enabled && s.shortcutsEnabled && <Badge tone="warning" title={st.error}>Not registered</Badge>}
                {!clash && st?.registered && <Badge tone="success">Active</Badge>}
                <Button size="sm" variant={recording === b.action ? 'primary' : 'secondary'} onClick={() => setRecording(recording === b.action ? null : b.action)}>{recording === b.action ? 'Press keys… (Esc cancels)' : 'Change'}</Button>
                <Switch checked={b.enabled} onCheckedChange={(v) => set((x) => ({ ...x, shortcuts: x.shortcuts.map((y) => (y.action === b.action ? { ...y, enabled: v } : y)) }))} label={<span className="sr-only">Enabled</span>} />
              </li>
            );
          })}
        </ul>
        {status?.some((x) => x.error) && <p className="mt-2 text-xs text-muted">“Not registered” usually means another program already uses those keys. Pick different keys.</p>}
        <Button className="mt-3" size="sm" variant="ghost" onClick={() => set((x) => ({ ...x, shortcuts: x.shortcuts.map((b) => ({ ...b, accelerator: DEFAULTS[b.action] ?? b.accelerator, enabled: true })) }))}><RotateCcw /> Restore default keys</Button>
      </Card>
    </div>
  );
}
const DEFAULTS: Record<string, string> = { toggleDps: 'CommandOrControl+Shift+D', toggleQuests: 'CommandOrControl+Shift+Q', toggleFarming: 'CommandOrControl+Shift+F', toggleMap: 'CommandOrControl+Shift+M', toggleEdit: 'CommandOrControl+Shift+O', resetCombat: 'CommandOrControl+Shift+R', hideAll: 'CommandOrControl+Shift+H' };

function Combat({ s, set }: TabProps) {
  const c = s.combat;
  const setC = (patch: Partial<AppSettings['combat']>) => set((x) => ({ ...x, combat: { ...x.combat, ...patch } }));
  return (
    <div className="max-w-3xl space-y-4">
      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="End a fight after (seconds without events)">{(id) => <NumberInput id={id} value={c.idleTimeoutS} min={2} max={600} onChange={(v) => setC({ idleTimeoutS: v ?? 10 })} />}</Field>
        <Field label="Rolling DPS window (seconds)">{(id) => <NumberInput id={id} value={c.rollingWindowS} min={1} max={120} onChange={(v) => setC({ rollingWindowS: v ?? 5 })} />}</Field>
        <Field label="Peak DPS window (seconds)">{(id) => <NumberInput id={id} value={c.peakWindowS} min={1} max={120} onChange={(v) => setC({ peakWindowS: v ?? 5 })} />}</Field>
        <Field label="Active-time gap (seconds)" hint="Longer pauses in someone’s damage don’t count as active time.">{(id) => <NumberInput id={id} value={c.activeGapS} min={1} max={120} onChange={(v) => setC({ activeGapS: v ?? 5 })} />}</Field>
        <div className="sm:col-span-2"><Switch checked={c.autoSave} onCheckedChange={(v) => setC({ autoSave: v })} label="Save fights automatically when they end" /></div>
        <Field label="Keep fights for (days, 0 = forever)" hint="Favourites are always kept.">{(id) => <NumberInput id={id} value={c.retentionDays} min={0} max={3650} onChange={(v) => setC({ retentionDays: Math.max(0, Math.round(v ?? 0)) })} />}</Field>
        <div className="self-end"><Button size="sm" onClick={() => api.combatApplyRetention().then((n) => toast({ tone: 'success', title: `Removed ${n} old fight${n === 1 ? '' : 's'}` })).catch((e) => reportError(e))}>Clean up now</Button></div>
      </Card>
      <Notice title="Definitions">DPS = damage ÷ whole fight duration (minimum 1 s, paused time excluded). Active DPS = damage ÷ that character’s active time. Contribution = share of all non-enemy damage. Duplicate events are ignored. See docs/API.md for the full list.</Notice>
    </div>
  );
}

function Sources({ s, set }: TabProps) {
  const { data } = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const tone = { available: 'success', running: 'success', unavailable: 'neutral', prohibited: 'danger', error: 'danger' } as const;
  return (
    <div className="max-w-4xl space-y-4">
      <Card>
        <Switch checked={s.demoMode} onCheckedChange={(v) => set((x) => ({ ...x, demoMode: v }))} label="Allow demo data" description="Simulated fights with fictional names, always labelled “Demo data”." />
      </Card>
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th className="px-4 py-2">Source</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Why</th></tr></thead>
          <tbody>
            {(data ?? []).map((p) => (
              <tr key={p.id} className="border-t border-line/60 align-top">
                <td className="px-4 py-2 font-medium">{p.name}<div className="text-xs font-normal text-muted">Confidence: {p.confidence}{p.freshness ? ` · last data ${dateTime(p.freshness)}` : ''}</div></td>
                <td className="px-4 py-2"><Badge tone={tone[p.status]}>{p.status}</Badge></td>
                <td className="px-4 py-2 text-muted">{p.reason}{p.error && <div className="text-danger">{p.error}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-muted">A live source will only be added if the publisher offers or clearly permits one. See docs/DATA_SOURCES.md.</p>
    </div>
  );
}

function Data({ s, set }: TabProps) {
  const qc = useQueryClient();
  const { data: backups, refetch } = useQuery({ queryKey: ['backups'], queryFn: api.backups });
  const [preview, setPreview] = useState<{ path: string; p: BackupPreview } | null>(null);
  const desktop = isTauri();
  const run = async (f: () => Promise<string | void | number>, ok: string) => {
    try {
      const r = await f();
      toast({ tone: 'success', title: ok, body: typeof r === 'string' ? r : undefined });
      void refetch();
    } catch (e) {
      reportError(e);
    }
  };
  return (
    <div className="max-w-4xl space-y-4">
      {!desktop && <Notice tone="warning" title="Files need the desktop app">Backups, export and import work in the desktop app only.</Notice>}
      <Card>
        <CardTitle>Backups</CardTitle>
        <Switch checked={s.autoBackup} onCheckedChange={(v) => set((x) => ({ ...x, autoBackup: v }))} label="Back up automatically (daily, at start-up)" />
        <Field label="Backups to keep" className="w-40">{(id) => <NumberInput id={id} value={s.backupsToKeep} min={1} max={100} onChange={(v) => set((x) => ({ ...x, backupsToKeep: Math.round(v ?? 7) }))} />}</Field>
        <div className="mt-3 flex gap-2"><Button disabled={!desktop} onClick={() => run(api.backupNow, 'Backup created')}><Archive /> Back up now</Button></div>
        <ul className="mt-3 max-h-56 overflow-y-auto text-sm">
          {(backups ?? []).length === 0 && <li className="text-muted">No backups yet.</li>}
          {(backups ?? []).map((b) => (
            <li key={b.path} className="flex items-center justify-between gap-2 border-b border-line/50 py-1">
              <span className="min-w-0 truncate">{b.name} <span className="text-xs text-muted">{dateTime(b.modified)} · {num(b.sizeBytes / 1024)} KB</span></span>
              <Button size="sm" variant="ghost" onClick={async () => {
                if (await confirmAction({ title: 'Restore this backup?', body: 'Your current data is backed up first, then replaced by this backup. The app reloads afterwards.', danger: true, confirmLabel: 'Restore' })) {
                  await run(() => api.backupRestore(b.path), 'Backup restored');
                  void qc.invalidateQueries();
                }
              }}>Restore</Button>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardTitle>Export and import</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!desktop} onClick={async () => { const p = await pickSave('Export all data', 'as2-tracker-export.json', [{ name: 'JSON', extensions: ['json'] }]).catch((e) => { reportError(e); return null; }); if (p) await run(() => api.dataExport(p), 'All data exported'); }}><FileDown /> Export everything (JSON)</Button>
          <Button disabled={!desktop} onClick={async () => { try { const p = await pickOpen('Import an AS2 Tracker export', [{ name: 'JSON', extensions: ['json'] }]); if (p) setPreview({ path: p, p: await api.dataImportPreview(p) }); } catch (e) { reportError(e, 'Not a valid export'); } }}><Upload /> Import everything…</Button>
          <Button disabled={!desktop} onClick={async () => { const p = await pickSave('Export settings', 'as2-tracker-settings.json', [{ name: 'JSON', extensions: ['json'] }]).catch(() => null); if (p) await run(() => api.settingsExport(p), 'Settings exported'); }}><Download /> Export settings</Button>
          <Button disabled={!desktop} onClick={async () => { try { const p = await pickOpen('Import settings', [{ name: 'JSON', extensions: ['json'] }]); if (!p) return; const r = await api.settingsImport(p); qc.setQueryData(keys.settings, r); toast({ tone: 'success', title: 'Settings imported' }); } catch (e) { reportError(e, 'Import failed'); } }}><Upload /> Import settings</Button>
        </div>
        <p className="mt-2 text-xs text-muted">Importing everything replaces your current data after making a backup. Character and build files can be shared from their own pages.</p>
      </Card>
      <Card>
        <CardTitle>Reset</CardTitle>
        <Button variant="ghost" onClick={async () => { if (await confirmAction({ title: 'Reset all settings?', body: 'Settings go back to defaults. Your characters and records are kept.', danger: true, confirmLabel: 'Reset settings' })) { try { const r = await api.resetSettings(); qc.setQueryData(keys.settings, r); toast({ tone: 'success', title: 'Settings reset' }); } catch (e) { reportError(e); } } }}><RotateCcw /> Reset settings to defaults</Button>
        <p className="mt-2 text-xs text-muted">To remove everything, uninstall the app and delete its data folder (shown under Diagnostics).</p>
      </Card>
      {preview && (
        <Dialog open onOpenChange={(o) => !o && setPreview(null)} title="Import everything?" description={`Exported ${dateTime(preview.p.exportedAt)} by version ${preview.p.appVersion} (database v${preview.p.schemaVersion})`} footer={<><Button onClick={() => setPreview(null)}>Cancel</Button><Button variant="danger" disabled={!preview.p.compatible} onClick={async () => { const path = preview.path; setPreview(null); await run(() => api.dataImportCommit(path), 'Data imported'); void qc.invalidateQueries(); }}>Replace my data</Button></>}>
          {!preview.p.compatible && <Notice tone="danger" title="This file cannot be imported">It was made by a different database version.</Notice>}
          {preview.p.warnings.map((w) => <p key={w} className="text-sm text-warning">{w}</p>)}
          <table className="mt-2 w-full text-sm"><thead className="text-left text-xs text-muted"><tr><th>Table</th><th className="text-right">In file</th><th className="text-right">You have now</th></tr></thead>
            <tbody className="tabular">{preview.p.tables.filter((t) => t.incoming || t.existing).map((t) => <tr key={t.table} className="border-t border-line/60"><td className="py-1">{t.table}</td><td className="text-right">{num(t.incoming)}</td><td className="text-right">{num(t.existing)}</td></tr>)}</tbody>
          </table>
        </Dialog>
      )}
    </div>
  );
}

function Performance({ s, set }: TabProps) {
  const { data: d } = useQuery({ queryKey: ['diagnostics'], queryFn: api.diagnostics, refetchInterval: 5000 });
  return (
    <div className="max-w-3xl space-y-4">
      <Card>
        <Field label="Performance mode">{(id) => <Select id={id} value={s.performanceMode} onChange={(e) => set((x) => ({ ...x, performanceMode: e.target.value }))} options={[{ value: 'max', label: 'Maximum (meter refresh every 0.1 s)' }, { value: 'balanced', label: 'Balanced (every 0.25 s)' }, { value: 'low', label: 'Low resource (every 1 s)' }]} />}</Field>
        <p className="mt-2 text-xs text-muted">Lower modes update the meter and overlays less often and use less CPU.</p>
      </Card>
      <Card className="grid grid-cols-3 gap-3">
        <Stat label="Memory (this process)" value={d?.memoryBytes ? `${num(d.memoryBytes / 1_048_576)} MB` : 'not measured'} sub="WebView2 runs in separate processes not counted here." />
        <Stat label="Uptime" value={d ? duration(d.uptimeS * 1000) : '–'} />
        <Stat label="Stored fights / events" value={d ? `${num(d.encounterCount)} / ${num(d.combatEventCount)}` : '–'} />
      </Card>
    </div>
  );
}

function Privacy() {
  return (
    <Card className="max-w-3xl space-y-2 text-sm">
      {[
        'All data is stored locally in a SQLite database in your user profile. Nothing is uploaded.',
        'No account, no telemetry, no analytics and no automatic network requests.',
        'The app never asks for or stores your game account password.',
        'Logs stay on this PC. They record errors and actions, not passwords. You decide whether to share an exported log.',
        'Links you open (for example a character profile URL) open in your browser.',
        'You can export everything, restore backups, or delete the data folder at any time.',
      ].map((t) => <p key={t} className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />{t}</p>)}
      <p className="pt-2 text-xs text-muted">Full text: docs/PRIVACY.md.</p>
    </Card>
  );
}

function Diagnostics() {
  const { data: d, refetch } = useQuery({ queryKey: ['diagnostics'], queryFn: api.diagnostics });
  const { data: info } = useQuery({ queryKey: ['app-info'], queryFn: api.appInfo });
  if (!d) return null;
  const text = [
    `AS2 Tracker ${d.appVersion}`, `OS: ${d.os} ${d.arch}`, `Database schema: v${d.schemaVersion}`, `Database size: ${num(d.dbSizeBytes / 1024)} KB`,
    `Uptime: ${duration(d.uptimeS * 1000)}`, `Memory: ${d.memoryBytes ? num(d.memoryBytes / 1_048_576) + ' MB' : 'n/a'}`,
    `Providers: ${d.providers.map((p) => `${p.id}=${p.status}`).join(', ')}`,
    `Shortcuts: ${d.shortcuts.map((x) => `${x.action}=${x.registered ? 'ok' : x.error ?? 'off'}`).join(', ')}`,
    `Recent errors: ${d.recentErrors.length}`, ...d.recentErrors.map((e) => `  ${e.at} [${e.source}] ${e.message}`),
  ].join('\n');
  return (
    <div className="max-w-4xl space-y-4">
      <Card className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Version" value={d.appVersion} />
        <Stat label="System" value={`${d.os} ${d.arch}`} />
        <Stat label="Database" value={`v${d.schemaVersion}`} sub={`${num(d.dbSizeBytes / 1024)} KB`} />
        <Stat label="Memory" value={d.memoryBytes ? `${num(d.memoryBytes / 1_048_576)} MB` : 'n/a'} />
      </Card>
      <Card className="text-sm">
        <CardTitle>Locations</CardTitle>
        <p><span className="text-muted">Database: </span><code className="break-all">{d.dbPath}</code></p>
        {info && <p><span className="text-muted">Data folder: </span><code className="break-all">{info.dataDir}</code></p>}
        {info && <p><span className="text-muted">Logs: </span><code className="break-all">{info.logDir}</code></p>}
      </Card>
      <Card className="text-sm">
        <CardTitle>Start-up</CardTitle>
        <p>Schema v{d.startup.schemaVersion}{d.startup.migratedFrom != null && ` (upgraded from v${d.startup.migratedFrom}, backup: ${d.startup.preMigrationBackup ?? 'none'})`}</p>
        {d.startup.recoveredFromCorruption && <Notice tone="warning" title="The database was repaired at start-up">{d.startup.recoveredFromCorruption}</Notice>}
        {d.startup.warnings.map((w) => <p key={w} className="text-warning">{w}</p>)}
      </Card>
      <Card>
        <CardTitle action={<Button size="sm" variant="ghost" onClick={() => void refetch()}>Refresh</Button>}>Recent errors</CardTitle>
        {d.recentErrors.length === 0 ? <p className="text-sm text-muted">None since start-up.</p> : (
          <ul className="max-h-60 overflow-y-auto text-xs">{d.recentErrors.map((e, i) => <li key={i} className="border-b border-line/50 py-1"><span className="text-muted">{dateTime(e.at, { seconds: true })} [{e.source}]</span> {e.message}</li>)}</ul>
        )}
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => navigator.clipboard.writeText(text).then(() => toast({ tone: 'success', title: 'Copied', body: 'Paths are not included.' })).catch((e) => reportError(e))}><ClipboardCopy /> Copy summary</Button>
        <Button disabled={!isTauri()} onClick={async () => { try { const p = await pickSave('Export logs', 'as2-tracker-logs.txt', [{ name: 'Text', extensions: ['txt'] }]); if (p) { const n = await api.logsExport(p); toast({ tone: 'success', title: `Exported ${n} bytes of logs`, body: 'Check the file before sharing it.' }); } } catch (e) { reportError(e); } }}><FileDown /> Export logs</Button>
      </div>
    </div>
  );
}

function About() {
  const { data: info } = useQuery({ queryKey: ['app-info'], queryFn: api.appInfo });
  return (
    <Card className="max-w-3xl space-y-2 text-sm">
      <p className="font-display text-lg font-semibold text-accent">AS2 Tracker {info?.version}</p>
      <p className="text-muted">{DISCLAIMER}</p>
      <p className="text-muted">No game assets, map images or game data are included. The app does not read game memory or files, capture network traffic, or automate input.</p>
      <p className="text-muted">The app is not “ban-proof” and makes no such claim. Use any third-party tool at your own risk and follow the publisher’s rules.</p>
      <p className="text-xs text-muted">Open-source libraries are listed in the project’s package files and THIRD_PARTY notices.</p>
    </Card>
  );
}
