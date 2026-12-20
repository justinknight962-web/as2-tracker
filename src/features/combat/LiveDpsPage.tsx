import { useState } from 'react';
import { CirclePause, CirclePlay, FlaskConical, Layers, Play, RotateCcw, Save, Square, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Notice, Select, Switch, SourceBadge, Input, Kbd } from '@/components/ui';
import { useCombat } from '@/stores/combat';
import { useSettings } from '@/hooks/data';
import { api } from '@/services/api';
import { confirmAction, reportError, toast, useUi } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { num } from '@/utils/format';
import { ActorDetail, MeterBars, SkillsTable, SummaryStats, TimelineChart, type MeterSort } from './components';

export default function LiveDpsPage() {
  const snap = useCombat((s) => s.snapshot);
  const { data: settings } = useSettings();
  const navigate = useUi((s) => s.navigate);
  const [sort, setSort] = useState<MeterSort>('dps');
  const [personalOnly, setPersonalOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState('');
  const s = snap?.summary;
  const run = (f: () => Promise<unknown>, done?: string) => f().then(() => done && toast({ tone: 'success', title: done })).catch((e) => reportError(e));
  const actor = s?.actors.find((a) => a.id === (selected ?? s.personalId));
  const hasData = !!s && s.eventCount > 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title={sections.dps.label}
        description="Party and personal DPS for the current fight. DPS = damage ÷ the whole fight’s duration (paused time excluded); active DPS uses only the time that character was hitting."
        badges={snap && <SourceBadge source={snap.provider === 'demo' ? 'simulated' : hasData ? 'manual' : 'unavailable'} />}
        actions={
          <Button variant="ghost" onClick={() => api.overlayToggle('dps').catch((e) => reportError(e))}><Layers /> DPS overlay <Kbd>Ctrl Shift D</Kbd></Button>
        }
      />
      <Notice tone="info" title="Live game combat data is unavailable">
        AION 2 has no public combat API or combat log file. Existing AION 2 meters read game network traffic, which this app will never do because it is unauthorised network interception. You can run the clearly labelled demo, or import fights in the documented JSON or CSV format from Combat History.{' '}
        <button className="text-accent underline" onClick={() => navigate('settings', 'sources')}>See data sources</button>
      </Notice>

      <Card className="flex flex-wrap items-center gap-2">
        {snap?.demoRunning ? (
          <Button variant="primary" onClick={() => run(() => api.combatDemo(false), 'Demo stopped')}><Square /> Stop demo</Button>
        ) : (
          <Button variant="primary" disabled={!settings?.demoMode} onClick={() => run(() => api.combatDemo(true), 'Demo started: simulated data with fictional names')}><FlaskConical /> Start demo fight</Button>
        )}
        {!settings?.demoMode && <span className="text-xs text-muted">Demo data is off in Settings.</span>}
        {s?.state === 'paused' ? (
          <Button onClick={() => run(() => api.combatPause(false))}><CirclePlay /> Resume</Button>
        ) : (
          <Button disabled={s?.state !== 'active'} onClick={() => run(() => api.combatPause(true))}><CirclePause /> Pause</Button>
        )}
        <Button disabled={!hasData} onClick={() => run(async () => { const id = await api.combatStop(); if (id == null) throw new Error('Nothing to save.'); }, 'Fight saved to history')}><Save /> End and save</Button>
        <Button disabled={!hasData} onClick={() => run(() => api.combatReset(true), 'Fight saved and reset')}><RotateCcw /> Save and reset <Kbd>Ctrl Shift R</Kbd></Button>
        <Button variant="ghost" disabled={!hasData} onClick={async () => {
          if (await confirmAction({ title: 'Discard this fight?', body: 'The current fight is cleared without saving.', danger: true, confirmLabel: 'Discard' })) run(() => api.combatReset(false), 'Fight discarded');
        }}><Trash2 /> Discard</Button>
        <div className="ml-auto flex items-center gap-2">
          <Input aria-label="New fight name" className="h-9 w-48" placeholder="New fight name (optional)" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          <Button onClick={() => run(() => api.combatStart(name || undefined), 'New fight started').then(() => setName(''))}><Play /> New fight</Button>
        </div>
      </Card>

      {s && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{snap.name || 'No fight'}</span>
            <Badge tone={s.state === 'active' ? 'success' : s.state === 'paused' ? 'warning' : 'neutral'}><span className="capitalize">{s.state}</span></Badge>
            <Badge title="How much the numbers can be trusted">Confidence: {snap.confidence}</Badge>
            <span className="text-xs text-muted">{num(s.eventCount)} events{s.duplicates ? ` · ${num(s.duplicates)} duplicates ignored` : ''}{s.rejected ? ` · ${num(s.rejected)} rejected` : ''}{snap.dropped ? ` · ${num(snap.dropped)} dropped (overload)` : ''}</span>
          </div>
          <SummaryStats summary={s} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card>
              <CardTitle action={
                <div className="flex items-center gap-2">
                  <Select aria-label="Sort meter by" className="h-7 w-36 text-xs" value={sort} onChange={(e) => setSort(e.target.value as MeterSort)} options={[{ value: 'dps', label: 'DPS' }, { value: 'damage', label: 'Total damage' }, { value: 'contribution', label: 'Contribution' }, { value: 'healing', label: 'Healing' }, { value: 'name', label: 'Name' }]} />
                  <div className="w-40"><Switch checked={personalOnly} onCheckedChange={setPersonalOnly} label="Only me" /></div>
                </div>
              }>Meter</CardTitle>
              <div className="mb-1 flex justify-end gap-2 pr-2 text-[11px] text-muted"><span>DPS</span><span className="w-20 text-right">Damage</span><span className="w-12 text-right">Share</span></div>
              <MeterBars summary={s} sort={sort} personalOnly={personalOnly} selected={actor?.id ?? null} onSelect={setSelected} />
              {!s.personalId && hasData && <p className="mt-2 text-xs text-muted">Your character could not be identified in this fight, so personal numbers are hidden.</p>}
            </Card>
            <Card>
              <CardTitle>{actor ? actor.name : 'Details'}</CardTitle>
              {actor ? <ActorDetail a={actor} /> : <p className="text-sm text-muted">Select a row.</p>}
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card><CardTitle>DPS over time</CardTitle>{s.timeline.length ? <TimelineChart summary={s} /> : <p className="py-8 text-center text-sm text-muted">No timeline yet.</p>}</Card>
            <Card><CardTitle>Skills · {actor?.name ?? '–'}</CardTitle><SkillsTable summary={s} actorId={actor?.id ?? null} /></Card>
          </div>
          {(s.targets.length > 0 || s.bursts.length > 0) && (
            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <CardTitle>Targets</CardTitle>
                <ul className="space-y-1 text-sm">{s.targets.map((t) => <li key={t.id} className="flex justify-between"><span>{t.name}</span><span className="tabular text-muted">{num(t.damage)} · {Math.round(t.share * 100)}%</span></li>)}</ul>
              </Card>
              <Card>
                <CardTitle>Burst windows (highest party damage)</CardTitle>
                <ul className="space-y-1 text-sm">{s.bursts.map((b, i) => <li key={i} className="flex justify-between"><span>{Math.round(b.startS)}s – {Math.round(b.endS)}s</span><span className="tabular text-muted">{num(b.dps)} DPS</span></li>)}</ul>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
