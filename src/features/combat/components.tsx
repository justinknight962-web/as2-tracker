/**
 * Meter, timeline and breakdown views shared by the live page, history and
 * overlay. Meter rows always sit on a dark track so the white labels keep
 * their contrast in every theme.
 */
import { useMemo } from 'react';
import type { EncounterSummary } from '@/bindings/EncounterSummary';
import type { ActorStats } from '@/bindings/ActorStats';
import { LineSeriesChart, useChartTheme } from '@/components/charts';
import { duration, num, pct } from '@/utils/format';
import { cn } from '@/utils/cn';

export type MeterSort = 'dps' | 'damage' | 'contribution' | 'healing' | 'name';

export function sortActors(actors: ActorStats[], by: MeterSort): ActorStats[] {
  const list = actors.filter((a) => a.kind !== 'enemy');
  if (by === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
  const key = { dps: 'dps', damage: 'damage', contribution: 'contribution', healing: 'healing' }[by] as keyof ActorStats;
  return [...list].sort((a, b) => Number(b[key]) - Number(a[key]));
}

/** Stable colour per actor id: colour follows the entity, not its rank. */
export function useActorColors(summary: EncounterSummary | null | undefined) {
  const t = useChartTheme();
  return useMemo(() => {
    const ids = [...new Set((summary?.actors ?? []).filter((a) => a.kind !== 'enemy').map((a) => a.id))].sort();
    const m = new Map<string, string>();
    ids.forEach((id, i) => m.set(id, t.colors[i % t.colors.length]));
    return m;
  }, [summary?.actors, t.colors]);
}

export function MeterBars({ summary, sort = 'dps', personalOnly = false, selected, onSelect, compact = false, max }: {
  summary: EncounterSummary;
  sort?: MeterSort;
  personalOnly?: boolean;
  selected?: string | null;
  onSelect?: (id: string) => void;
  compact?: boolean;
  max?: number;
}) {
  const colors = useActorColors(summary);
  let rows = sortActors(summary.actors, sort);
  if (personalOnly) rows = rows.filter((a) => a.id === summary.personalId);
  if (max) rows = rows.slice(0, max);
  const metric = (a: ActorStats) => (sort === 'healing' ? a.healing : sort === 'damage' || sort === 'name' ? a.damage : sort === 'contribution' ? a.contribution : a.dps);
  const top = Math.max(1, ...rows.map(metric));
  if (!rows.length) return <p className="py-3 text-center text-sm text-muted">{personalOnly ? 'Your character is not in this fight.' : 'No damage recorded yet.'}</p>;
  return (
    <ol className={cn('space-y-1', compact && 'space-y-0.5')} aria-label="Damage meter">
      {rows.map((a, i) => {
        const me = a.id === summary.personalId;
        const w = (metric(a) / top) * 100;
        const Row = onSelect ? 'button' : 'div';
        return (
          <li key={a.id}>
            <Row
              {...(onSelect ? { onClick: () => onSelect(a.id), 'aria-pressed': selected === a.id } : {})}
              className={cn('relative block w-full overflow-hidden rounded bg-[#10151F] text-left', compact ? 'h-6' : 'h-8', selected === a.id && 'ring-1 ring-accent')}
            >
              <span className="absolute inset-y-0 left-0 opacity-60" style={{ width: `${w}%`, background: colors.get(a.id) }} aria-hidden />
              <span className={cn('relative flex h-full items-center gap-2 px-2', compact ? 'text-xs' : 'text-sm')} style={{ textShadow: '0 1px 2px rgba(0,0,0,.8)' }}>
                <span className="tabular w-4 shrink-0 text-right text-white/80">{i + 1}</span>
                <span className={cn('min-w-0 flex-1 truncate text-white', me && 'font-semibold')}>{a.name}{me && ' ★'}</span>
                <span className="tabular shrink-0 text-white">{num(a.dps)}</span>
                {!compact && <span className="tabular w-20 shrink-0 text-right text-white/80">{num(a.damage)}</span>}
                <span className="tabular w-12 shrink-0 text-right text-white/80">{pct(a.contribution)}</span>
              </span>
            </Row>
          </li>
        );
      })}
    </ol>
  );
}

export function TimelineChart({ summary, height = 220 }: { summary: EncounterSummary; height?: number }) {
  const data = summary.timeline.map((p) => ({ t: p.t, party: Math.round(p.partyDps), you: Math.round(p.personalDps) }));
  const series = [{ key: 'party', label: 'Party DPS (rolling)' }, ...(summary.personalId ? [{ key: 'you', label: 'Your DPS (rolling)' }] : [])];
  return <LineSeriesChart data={data} x="t" series={series} height={height} xFormat={(s) => duration(s * 1000)} xLabel="Time into fight" />;
}

export function SkillsTable({ summary, actorId }: { summary: EncounterSummary; actorId: string | null }) {
  const rows = summary.skills.filter((s) => s.actorId === actorId).sort((a, b) => b.damage + b.healing - (a.damage + a.healing));
  if (!actorId) return <p className="text-sm text-muted">Select a row in the meter to see its skills.</p>;
  if (!rows.length) return <p className="text-sm text-muted">No skill data for this actor.</p>;
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-card text-left text-xs text-muted">
          <tr><th className="py-1 pr-2">Skill</th><th className="py-1 pr-2 text-right">Uses</th><th className="py-1 pr-2 text-right">Damage</th><th className="py-1 pr-2 text-right">Share</th><th className="py-1 pr-2 text-right">Crit</th><th className="py-1 text-right">Max hit</th></tr>
        </thead>
        <tbody className="tabular">
          {rows.map((s) => (
            <tr key={s.skillId} className="border-t border-line/60">
              <td className="py-1 pr-2">{s.name}</td>
              <td className="py-1 pr-2 text-right">{num(s.uses)}</td>
              <td className="py-1 pr-2 text-right">{num(s.damage || s.healing)}</td>
              <td className="py-1 pr-2 text-right">{pct(s.share)}</td>
              <td className="py-1 pr-2 text-right">{pct(s.uses ? s.crits / s.uses : 0)}</td>
              <td className="py-1 text-right">{num(s.maxHit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ActorDetail({ a }: { a: ActorStats }) {
  const rows: [string, string][] = [
    ['DPS (whole fight)', num(a.dps)], ['Active DPS', num(a.activeDps)], ['Rolling DPS', num(a.rollingDps)], ['Peak DPS', num(a.peakDps)],
    ['Damage', num(a.damage)], ['Contribution', pct(a.contribution, 1)], ['Hits', num(a.hits)], ['Crit rate', pct(a.critRate, 1)],
    ['Max hit', num(a.maxHit)], ['Healing', num(a.healing)], ['Overhealing', num(a.overhealing)], ['Damage taken', num(a.damageTaken)],
    ['Deaths', num(a.deaths)], ['Active time', duration(a.activeMs)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
      {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-2 border-b border-line/40 py-0.5"><dt className="text-muted">{k}</dt><dd className="tabular">{v}</dd></div>)}
    </dl>
  );
}

export function SummaryStats({ summary }: { summary: EncounterSummary }) {
  const items: [string, string, string?][] = [
    ['Party DPS', num(summary.partyDps), 'Total damage ÷ fight duration'],
    ['Rolling DPS', num(summary.partyRollingDps), 'Last few seconds'],
    ['Peak DPS', num(summary.partyPeakDps)],
    ['Duration', duration(summary.durationMs), summary.pausedMs ? `${duration(summary.pausedMs)} paused (excluded)` : undefined],
    ['Total damage', num(summary.totalDamage)],
    ['Crit rate', pct(summary.critRate, 1)],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {items.map(([k, v, sub]) => (
        <div key={k} className="rounded-lg border border-line bg-card px-3 py-2">
          <div className="text-xs text-muted">{k}</div>
          <div className="tabular font-display text-xl font-semibold">{v}</div>
          {sub && <div className="text-[11px] text-muted">{sub}</div>}
        </div>
      ))}
    </div>
  );
}
