/**
 * Greedy nearest-neighbour ordering of the user's own markers. A simple,
 * explainable heuristic: it knows nothing about terrain or travel options.
 */
export interface Point { id?: number | null; x: number; y: number }

export function routeOrder<T extends Point>(points: T[]): { marker: T; distance: number }[] {
  if (!points.length) return [];
  const left = [...points];
  const out: { marker: T; distance: number }[] = [{ marker: left.shift()!, distance: 0 }];
  while (left.length) {
    const last = out[out.length - 1].marker;
    let best = 0;
    let bestD = Infinity;
    left.forEach((p, i) => {
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    out.push({ marker: left.splice(best, 1)[0], distance: bestD });
  }
  return out;
}

export const routeLength = (r: { distance: number }[]) => r.reduce((a, s) => a + s.distance, 0);
