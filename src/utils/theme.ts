/**
 * Theme presets and colour maths. The default preset is the specification's
 * palette. A custom accent is nudged until it meets WCAG contrast targets:
 * accent vs background >= 3:1, text on accent >= 4.5:1.
 */
import type { ThemeSettings } from '@/bindings/ThemeSettings';

export interface Palette {
  bg: string; panel: string; card: string; border: string;
  accent: string; accent2: string; onAccent: string;
  text: string; muted: string;
  success: string; warning: string; danger: string; info: string;
  hover: string; scheme: 'dark' | 'light';
}

export const PRESETS: Record<string, { label: string; palette: Palette }> = {
  nexus: {
    label: 'Nexus gold (default)',
    palette: {
      bg: '#0B0F17', panel: '#121824', card: '#1B2432', border: '#2C3748',
      accent: '#D4AF37', accent2: '#F2D675', onAccent: '#0B0F17',
      text: '#F5F7FA', muted: '#9CA9BA',
      success: '#35C98B', warning: '#F2B84B', danger: '#E45B65', info: '#5B9DFF',
      hover: 'rgba(255,255,255,0.05)', scheme: 'dark',
    },
  },
  midnight: {
    label: 'Midnight meter',
    palette: {
      bg: '#06080D', panel: '#0C111B', card: '#121A27', border: '#22304A',
      accent: '#5B9DFF', accent2: '#9CC3FF', onAccent: '#06080D',
      text: '#EEF2F8', muted: '#93A3B8',
      success: '#35C98B', warning: '#F2B84B', danger: '#E45B65', info: '#5B9DFF',
      hover: 'rgba(255,255,255,0.05)', scheme: 'dark',
    },
  },
  daylight: {
    label: 'Daylight',
    palette: {
      bg: '#F3F1EC', panel: '#FBFAF7', card: '#FFFFFF', border: '#D8D2C4',
      accent: '#8A6A0C', accent2: '#B48A12', onAccent: '#FFFFFF',
      text: '#18202C', muted: '#556070',
      success: '#137A4F', warning: '#8F5B00', danger: '#B3261E', info: '#1F5FC7',
      hover: 'rgba(0,0,0,0.04)', scheme: 'light',
    },
  },
  contrast: {
    label: 'High contrast',
    palette: {
      bg: '#000000', panel: '#000000', card: '#0A0A0A', border: '#FFFFFF',
      accent: '#FFD400', accent2: '#FFE866', onAccent: '#000000',
      text: '#FFFFFF', muted: '#E6E6E6',
      success: '#4CFF9E', warning: '#FFC94D', danger: '#FF6B75', info: '#7DB5FF',
      hover: 'rgba(255,255,255,0.12)', scheme: 'dark',
    },
  },
};

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export function mix(a: string, b: string, t: number): string {
  const [p, q] = [hexToRgb(a), hexToRgb(b)];
  return rgbToHex([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
}

export function isHex(v: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(v);
}

/** Moves the accent towards white or black until both contrast targets hold. */
export function fitAccent(accent: string, bg: string): { accent: string; onAccent: string } {
  const towards = luminance(bg) < 0.5 ? '#FFFFFF' : '#000000';
  let a = accent;
  for (let i = 0; i <= 20; i++) {
    a = mix(accent, towards, i / 20);
    if (contrast(a, bg) >= 3) break;
  }
  const pick = (c: string) => (contrast(c, '#000000') >= contrast(c, '#FFFFFF') ? '#000000' : '#FFFFFF');
  let on = pick(a);
  // Mid-tones can fail both: nudge the accent away from the text colour.
  for (let i = 1; contrast(a, on) < 4.5 && i <= 20; i++) {
    a = mix(a, on === '#000000' ? '#FFFFFF' : '#000000', 0.05);
    on = pick(a);
  }
  return { accent: a, onAccent: on };
}

export function resolvePalette(t: ThemeSettings): Palette {
  if (t.preset !== 'custom') return (PRESETS[t.preset] ?? PRESETS.nexus).palette;
  const base = PRESETS.nexus.palette;
  const { accent, onAccent } = fitAccent(isHex(t.accent) ? t.accent : base.accent, base.bg);
  return { ...base, accent, onAccent, accent2: mix(accent, '#FFFFFF', 0.35) };
}

export function applyTheme(t: ThemeSettings, root: HTMLElement = document.documentElement): Palette {
  const p = resolvePalette(t);
  const vars: Record<string, string> = {
    '--nx-bg': p.bg, '--nx-panel': p.panel, '--nx-card': p.card, '--nx-border': p.border,
    '--nx-accent': p.accent, '--nx-accent-2': p.accent2, '--nx-on-accent': p.onAccent,
    '--nx-text': p.text, '--nx-muted': p.muted, '--nx-success': p.success, '--nx-warning': p.warning,
    '--nx-danger': p.danger, '--nx-info': p.info, '--nx-hover': p.hover,
    '--nx-font-scale': String(t.fontScale || 1),
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = p.scheme;
  root.dataset.scheme = p.scheme;
  root.dataset.reducedMotion = String(t.reducedMotion);
  root.dataset.compact = String(t.compact);
  return p;
}

/**
 * Categorical chart colours (validated with the dataviz palette checker:
 * dark steps on #1B2432, CVD-safe adjacent order). Assigned in fixed order,
 * never cycled; colour follows the entity, not its rank.
 */
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
/** Dash patterns used as a second channel in colour-blind mode. */
export const DASHES = ['0', '6 3', '2 3', '10 3 2 3', '1 4', '8 6', '4 2 1 2', '12 4'];

export function seriesColors(scheme: 'dark' | 'light'): string[] {
  return scheme === 'light' ? SERIES_LIGHT : SERIES_DARK;
}
