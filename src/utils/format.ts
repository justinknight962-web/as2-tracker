/** Formatting that follows the user's number, date and time-zone settings. */
export interface FormatPrefs {
  numberFormat: string;
  dateFormat: string;
  displayTimeZone: string;
}

let prefs: FormatPrefs = { numberFormat: 'locale', dateFormat: 'locale', displayTimeZone: 'system' };
export function setFormatPrefs(p: FormatPrefs) {
  prefs = p;
}

export function zone(tz?: string): string | undefined {
  const z = tz ?? prefs.displayTimeZone;
  return !z || z === 'system' ? undefined : z;
}

export function num(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '–';
  if (prefs.numberFormat === 'plain') return v.toFixed(digits);
  if (prefs.numberFormat === 'compact' && Math.abs(v) >= 10_000) {
    return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v);
  }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
}

export function pct(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${(v * 100).toFixed(digits)}%`;
}

export function kina(v: number | null | undefined): string {
  return v == null ? '–' : `${num(v)} Kina`;
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** Date + time in the display zone, honouring the chosen date format. */
export function dateTime(iso: string | number | null | undefined, opts: { tz?: string; seconds?: boolean; dateOnly?: boolean } = {}): string {
  if (iso == null || iso === '') return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  const tz = zone(opts.tz);
  if (prefs.dateFormat === 'locale') {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: tz, year: 'numeric', month: 'short', day: 'numeric',
      ...(opts.dateOnly ? {} : { hour: '2-digit', minute: '2-digit', ...(opts.seconds ? { second: '2-digit' } : {}) }),
    }).format(d);
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const date = prefs.dateFormat === 'iso' ? `${parts.year}-${parts.month}-${parts.day}` : prefs.dateFormat === 'mdy' ? `${parts.month}/${parts.day}/${parts.year}` : `${parts.day}/${parts.month}/${parts.year}`;
  return opts.dateOnly ? date : `${date} ${parts.hour}:${parts.minute}${opts.seconds ? ':' + parts.second : ''}`;
}

export function clock(iso: string | number | Date, tz?: string, seconds = false): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: zone(tz), hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23' }).format(new Date(iso));
}

/** Short name of a zone at a moment, e.g. "AEDT" or "GMT+11". */
export function zoneName(tz: string | undefined, at: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-AU', { timeZone: zone(tz), timeZoneName: 'short' }).formatToParts(at).find((x) => x.type === 'timeZoneName');
  return p?.value ?? (tz || 'local');
}

export function duration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '–';
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export function countdown(targetIso: string | null | undefined, now = Date.now()): string {
  if (!targetIso) return '–';
  const ms = Date.parse(targetIso) - now;
  if (ms <= 0) return 'now';
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d > 0 ? `${d}d ${h}h ${pad(mm)}m` : h > 0 ? `${h}h ${pad(mm)}m` : `${mm}m ${pad(Math.floor((ms % 60000) / 1000))}s`;
}

export function hours(h: number | null | undefined): string {
  if (h == null || !Number.isFinite(h)) return '–';
  if (h < 1) return `${Math.round(h * 60)} min`;
  return `${h.toFixed(1)} h`;
}

export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
