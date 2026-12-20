/**
 * Parses the "Stat: value" lines users type on build items and adds them up.
 * This is plain addition of the user's numbers: no game formulas, caps or
 * scaling are applied.
 */
export function parseStats(text: string): { stats: Map<string, number>; errors: string[] } {
  const stats = new Map<string, number>();
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /^(.+?)\s*[:=]\s*([+-]?\d+(?:[.,]\d+)?)\s*(%?)$/.exec(line);
    if (!m) {
      errors.push(`Line ${i + 1}: “${line}” is not “Stat: number”.`);
      return;
    }
    const key = m[1].trim() + (m[3] ? ' %' : '');
    stats.set(key, (stats.get(key) ?? 0) + Number(m[2].replace(',', '.')));
  });
  return { stats, errors };
}

export function sumStats(texts: string[]): Map<string, number> {
  const total = new Map<string, number>();
  for (const t of texts) for (const [k, v] of parseStats(t).stats) total.set(k, (total.get(k) ?? 0) + v);
  return total;
}

export function compareStats(a: Map<string, number>, b: Map<string, number>) {
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x.localeCompare(y));
  return keys.map((k) => ({ stat: k, a: a.get(k) ?? 0, b: b.get(k) ?? 0, diff: (b.get(k) ?? 0) - (a.get(k) ?? 0) }));
}
