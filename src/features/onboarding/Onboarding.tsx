/** First-run setup: ten short steps, every one skippable except privacy. */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Rocket, ShieldCheck } from 'lucide-react';
import { api } from '@/services/api';
import { entities } from '@/services/entities';
import { useSettings, useUpdateSettings } from '@/hooks/data';
import { Badge, Button, Card, Checkbox, Field, Input, NumberInput, Select, Switch } from '@/components/ui';
import { DISCLAIMER, overlayKinds } from '@/localisation/en';
import { PRESETS as DASH_PRESETS, normalize } from '@/features/dashboard/layouts';
import { reportError } from '@/stores/ui';
import type { AppSettings } from '@/bindings/AppSettings';
import { cn } from '@/utils/cn';

const STEPS = ['Welcome', 'Language', 'Region', 'Server', 'Character', 'Data sources', 'Overlays', 'Dashboard', 'Privacy', 'Launch'] as const;

const REGIONS = [
  { value: 'global', label: 'Global (NA / EU)' },
  { value: 'kr', label: 'Korea' },
  { value: 'tw', label: 'Taiwan' },
  { value: 'other', label: 'Other / not sure' },
];

export default function Onboarding() {
  const { data: initial } = useSettings();
  const save = useUpdateSettings();
  const [step, setStep] = useState(0);
  const [s, setS] = useState<AppSettings>(() => structuredClone(initial!));
  const [char, setChar] = useState({ name: '', className: '', level: 1 });
  const [privacyOk, setPrivacyOk] = useState(false);
  const [dashPreset, setDashPreset] = useState('Default');
  const [busy, setBusy] = useState(false);
  const { data: zones } = useQuery({ queryKey: ['time-zones'], queryFn: api.timeZones, staleTime: Infinity });
  const { data: providers } = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const { data: profiles } = useQuery({ queryKey: ['overlay-profiles'], queryFn: api.overlayProfiles });
  const zoneOptions = useMemo(() => (zones ?? ['UTC']).map((z) => ({ value: z, label: z })), [zones]);

  const last = step === STEPS.length - 1;
  const canNext = step !== 8 || privacyOk;

  async function finish() {
    setBusy(true);
    try {
      let activeCharacterId = s.activeCharacterId ?? null;
      if (char.name.trim()) {
        const c = await entities.save('characters', {
          name: char.name.trim(), region: s.region, server: s.server, className: char.className.trim(), level: Math.max(1, char.level || 1),
          faction: '', gearScore: null, kina: 0, color: '#D4AF37', profileUrl: null, notes: '', archived: false, sortOrder: 0, source: 'manual',
        });
        activeCharacterId = c.id ?? null;
      }
      await save.mutateAsync({
        ...s,
        activeCharacterId,
        dashboards: [{ name: dashPreset, widgets: normalize(DASH_PRESETS[dashPreset]) }],
        activeDashboard: dashPreset,
        onboarded: true,
      });
      if (s.activeOverlayProfile) await api.overlayApplyProfile(s.activeOverlayProfile).catch(() => {});
    } catch (e) {
      reportError(e, 'Setup could not be saved');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-3xl">
        <div className="mb-5 flex items-center gap-3">
          <img src="/icon.png" alt="" className="size-10" />
          <div>
            <h1 className="font-display text-xl font-bold tracking-wider text-accent">AS2 TRACKER</h1>
            <p className="text-xs text-muted">Setup · step {step + 1} of {STEPS.length}</p>
          </div>
        </div>
        <ol className="mb-4 flex flex-wrap gap-1" aria-label="Setup steps">
          {STEPS.map((name, i) => (
            <li key={name} aria-current={i === step ? 'step' : undefined} className={cn('h-1.5 flex-1 rounded-full', i < step ? 'bg-accent' : i === step ? 'bg-accent-2' : 'bg-line')} title={name}>
              <span className="sr-only">{name}{i < step ? ' (done)' : ''}</span>
            </li>
          ))}
        </ol>
        <Card className="min-h-[360px] p-6">
          <h2 className="mb-4 font-display text-lg font-semibold">{STEPS[step]}</h2>

          {step === 0 && (
            <div className="space-y-3 text-sm text-muted">
              <p className="text-fg">A local companion for AION 2: daily and weekly checklists for every character, quest and collection tracking, farming and economy notes, boss timers, build plans and desktop overlays you can place over the game window.</p>
              <p>It never reads game memory, captures network traffic, sends inputs to the game or automates gameplay. Live game data is unavailable because no permitted data source exists today, so the app works from what you enter, files you import, and clearly labelled demo data.</p>
              <p>Everything is stored on this PC. No account is needed.</p>
              <p className="text-xs">{DISCLAIMER}</p>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <Field label="Language" hint="Only English is available in this version.">
                {(id) => <Select id={id} value={s.language} onChange={(e) => setS({ ...s, language: e.target.value })} options={[{ value: 'en', label: 'English' }]} />}
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Date format">
                  {(id) => <Select id={id} value={s.dateFormat} onChange={(e) => setS({ ...s, dateFormat: e.target.value })} options={[{ value: 'locale', label: 'System default' }, { value: 'iso', label: 'YYYY-MM-DD' }, { value: 'dmy', label: 'DD/MM/YYYY' }, { value: 'mdy', label: 'MM/DD/YYYY' }]} />}
                </Field>
                <Field label="Numbers">
                  {(id) => <Select id={id} value={s.numberFormat} onChange={(e) => setS({ ...s, numberFormat: e.target.value })} options={[{ value: 'locale', label: 'System default (1,234,567)' }, { value: 'compact', label: 'Compact (1.2M)' }, { value: 'plain', label: 'Plain (1234567)' }]} />}
                </Field>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <Field label="Game region" hint="Used to group characters and to share server-wide task progress.">
                {(id) => <Select id={id} value={s.region} onChange={(e) => setS({ ...s, region: e.target.value })} options={REGIONS} />}
              </Field>
              <Field label="Show times in" hint="Your PC's zone is used unless you pick another.">
                {(id) => <Select id={id} value={s.displayTimeZone} onChange={(e) => setS({ ...s, displayTimeZone: e.target.value })} options={[{ value: 'system', label: 'This PC’s time zone' }, ...zoneOptions]} />}
              </Field>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <Field label="Server name" hint="Optional. Characters on the same server share server-wide tasks such as Duty Missions.">
                {(id) => <Input id={id} value={s.server} maxLength={60} onChange={(e) => setS({ ...s, server: e.target.value })} placeholder="e.g. the server you play on" />}
              </Field>
              <Field label="Server time zone" hint="Shown next to your local time in the top bar.">
                {(id) => <Select id={id} value={s.serverTimeZone} onChange={(e) => setS({ ...s, serverTimeZone: e.target.value })} options={zoneOptions} />}
              </Field>
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                <p className="font-medium">Reset schedule (unconfirmed)</p>
                <p className="mt-1 text-muted">Fan guides disagree on reset times. The default is daily at 07:00 UTC and weekly on Wednesday. Change it here or later in Settings &gt; Resets after checking in game.</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                  <Field label="Daily reset (HH:MM)">{(id) => <Input id={id} value={s.reset.dailyTime} pattern="[0-2][0-9]:[0-5][0-9]" onChange={(e) => setS({ ...s, reset: { ...s.reset, dailyTime: e.target.value } })} />}</Field>
                  <Field label="Weekly reset day">{(id) => <Select id={id} value={s.reset.weeklyDay} onChange={(e) => setS({ ...s, reset: { ...s.reset, weeklyDay: Number(e.target.value) } })} options={['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => ({ value: i + 1, label: d }))} />}</Field>
                  <Field label="Schedule zone">{(id) => <Select id={id} value={s.reset.timeZone} onChange={(e) => setS({ ...s, reset: { ...s.reset, timeZone: e.target.value } })} options={zoneOptions} />}</Field>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <p className="text-sm text-muted">Add your first character. You can add more, including other characters on the same account, in Character Profiles. Nothing is linked to your game account and no password is ever asked for.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Character name" className="sm:col-span-1">{(id) => <Input id={id} value={char.name} maxLength={60} onChange={(e) => setChar({ ...char, name: e.target.value })} />}</Field>
                <Field label="Class">{(id) => <Input id={id} value={char.className} maxLength={40} onChange={(e) => setChar({ ...char, className: e.target.value })} />}</Field>
                <Field label="Level">{(id) => <NumberInput id={id} value={char.level} min={1} max={999} onChange={(v) => setChar({ ...char, level: v ?? 1 })} />}</Field>
              </div>
              <p className="text-xs text-muted">Leave the name empty to skip.</p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <ul className="space-y-1.5">
                {(providers ?? []).map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 rounded border border-line/60 px-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{p.name}</p>
                      <p className="text-xs text-muted">{p.reason}</p>
                    </div>
                    <Badge tone={p.status === 'available' || p.status === 'running' ? 'success' : p.status === 'prohibited' ? 'danger' : 'neutral'}>{p.status}</Badge>
                  </li>
                ))}
              </ul>
              <Switch checked={s.demoMode} onCheckedChange={(v) => setS({ ...s, demoMode: v })} label="Allow demo data" description="Lets you run simulated fights with fictional names to try the meter and overlays. Demo data is always labelled." />
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <p className="text-sm text-muted">Overlays are small always-on-top windows. Pick a starting profile; each one decides which of these are shown: {Object.values(overlayKinds).join(', ')}.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(profiles ?? []).map((p) => (
                  <button key={p.id} onClick={() => setS({ ...s, activeOverlayProfile: p.name })} aria-pressed={s.activeOverlayProfile === p.name} className={cn('rounded-md border px-3 py-2 text-left text-sm', s.activeOverlayProfile === p.name ? 'border-accent bg-accent/10' : 'border-line hover:bg-hover')}>
                    {p.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted">Overlays only show information from this app. They never click, type or move in the game. Check the publisher’s rules before using any overlay while playing.</p>
            </div>
          )}

          {step === 7 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.keys(DASH_PRESETS).map((name) => (
                <button key={name} onClick={() => setDashPreset(name)} aria-pressed={dashPreset === name} className={cn('rounded-md border px-3 py-3 text-left', dashPreset === name ? 'border-accent bg-accent/10' : 'border-line hover:bg-hover')}>
                  <p className="text-sm font-medium">{name}</p>
                  <p className="text-xs text-muted">{DASH_PRESETS[name].filter((w) => w.visible).length} cards. You can rearrange them any time.</p>
                </button>
              ))}
            </div>
          )}

          {step === 8 && (
            <div className="space-y-3 text-sm">
              <ul className="space-y-2 text-muted">
                {[
                  'Your data stays in a database on this PC. Nothing is uploaded.',
                  'There is no telemetry and no account. The app makes no network requests on its own.',
                  'Logs are written locally and contain no passwords. You choose whether to share them.',
                  'The app never asks for your game account password.',
                  'Backups are made on this PC. You can export or delete everything from Settings > Data.',
                ].map((t) => (
                  <li key={t} className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />{t}</li>
                ))}
              </ul>
              <Checkbox checked={privacyOk} onChange={setPrivacyOk} label="I understand how my data is handled." />
            </div>
          )}

          {step === 9 && (
            <div className="space-y-2 text-sm text-muted">
              <p className="text-fg">You are ready.</p>
              <ul className="list-inside list-disc space-y-1">
                <li>Region: {REGIONS.find((r) => r.value === s.region)?.label}{s.server ? `, server ${s.server}` : ''}</li>
                <li>Character: {char.name.trim() || 'none yet'}</li>
                <li>Demo data: {s.demoMode ? 'allowed' : 'off'}</li>
                <li>Overlay profile: {s.activeOverlayProfile}</li>
                <li>Dashboard: {dashPreset}</li>
              </ul>
              <p>Shortcuts such as Ctrl+Shift+D control only this app’s overlays. Press Ctrl+K inside the app to search.</p>
            </div>
          )}
        </Card>
        <div className="mt-4 flex items-center justify-between">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
            <ArrowLeft /> Back
          </Button>
          {last ? (
            <Button variant="primary" size="lg" onClick={finish} disabled={busy}>
              <Rocket /> {busy ? 'Saving…' : 'Open AS2 Tracker'}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setStep(step + 1)} disabled={!canNext}>
              {step === 8 ? <Check /> : null} Next <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
