/**
 * Boss respawn estimate, matching the backend's notifications::next_spawn:
 * last recorded defeat + the respawn interval the user entered. Nothing is
 * assumed about the game; without both numbers there is no estimate.
 */
import type { Boss } from '@/bindings/Boss';
import type { BossObservation } from '@/bindings/BossObservation';

export interface SpawnEstimate {
  /** Epoch ms of the estimated (or official) next spawn. */
  at: number;
  lastDefeat: number;
  /** True only when the user marked the schedule as official. */
  confirmed: boolean;
  /** A spawn was recorded after the last defeat: the boss should be up now. */
  seenUp: boolean;
}

export function nextSpawn(boss: Boss, obs: BossObservation[], _now = Date.now()): SpawnEstimate | null {
  if (boss.respawnMinutes == null || boss.respawnMinutes <= 0) return null;
  const times = (kind: string) => obs.filter((o) => o.kind === kind).map((o) => Date.parse(o.observedAt)).filter(Number.isFinite);
  const defeats = times('defeat');
  if (!defeats.length) return null;
  const lastDefeat = Math.max(...defeats);
  const spawns = times('spawn');
  const lastSpawn = spawns.length ? Math.max(...spawns) : -Infinity;
  return {
    at: lastDefeat + boss.respawnMinutes * 60_000,
    lastDefeat,
    confirmed: boss.reliability === 'official',
    seenUp: lastSpawn > lastDefeat,
  };
}

/** Average gap between consecutive recorded spawns, as an observed hint (minutes). */
export function observedInterval(obs: BossObservation[]): { minutes: number; samples: number } | null {
  const spawns = obs.filter((o) => o.kind === 'spawn').map((o) => Date.parse(o.observedAt)).filter(Number.isFinite).sort((a, b) => a - b);
  if (spawns.length < 2) return null;
  const gaps = spawns.slice(1).map((t, i) => t - spawns[i]);
  return { minutes: gaps.reduce((a, b) => a + b, 0) / gaps.length / 60_000, samples: gaps.length };
}
