import { describe, expect, it } from 'vitest';
import { applyTheme, contrast, fitAccent, hexToRgb, isHex, mix, PRESETS, resolvePalette, rgbToHex, SERIES_DARK, SERIES_LIGHT } from './theme';

const theme = (over = {}) => ({ preset: 'custom', accent: '#D4AF37', fontScale: 1, reducedMotion: false, colorblindCharts: false, compact: false, ...over });

describe('colour maths', () => {
  it('converts hex both ways', () => {
    expect(hexToRgb('#FF8000')).toEqual([255, 128, 0]);
    expect(hexToRgb('#abc')).toEqual([170, 187, 204]);
    expect(rgbToHex([255, 128, 0])).toBe('#FF8000');
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  });
  it('matches the WCAG contrast formula', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
  });
  it('validates hex input', () => {
    expect(isHex('#D4AF37')).toBe(true);
    expect(isHex('D4AF37')).toBe(false);
    expect(isHex('#D4AF3')).toBe(false);
  });
});

describe('fitAccent', () => {
  const bg = PRESETS.nexus.palette.bg;
  it.each(['#D4AF37', '#000000', '#1B2432', '#0000FF', '#FF0000', '#777777', '#FFFFFF'])('keeps %s readable on the dark background', (accent) => {
    const r = fitAccent(accent, bg);
    expect(contrast(r.accent, bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(r.accent, r.onAccent)).toBeGreaterThanOrEqual(4.5);
  });
  it('leaves an accent that already passes alone', () => {
    expect(fitAccent('#D4AF37', bg).accent).toBe('#D4AF37');
  });
});

describe('presets', () => {
  it.each(Object.keys(PRESETS))('%s meets the text and accent contrast targets', (name) => {
    const p = PRESETS[name].palette;
    expect(contrast(p.text, p.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.text, p.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.muted, p.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.accent, p.onAccent)).toBeGreaterThanOrEqual(4.5);
  });
  it('falls back to the default preset for an unknown name', () => {
    expect(resolvePalette(theme({ preset: 'nope' }))).toEqual(PRESETS.nexus.palette);
  });
  it('fixes an invalid custom accent', () => {
    expect(resolvePalette(theme({ accent: 'red' })).accent).toBe(PRESETS.nexus.palette.accent);
  });
  it('writes CSS variables and flags to the root element', () => {
    const el = document.createElement('div');
    applyTheme(theme({ preset: 'daylight', fontScale: 1.2, compact: true }), el);
    expect(el.style.getPropertyValue('--nx-bg')).toBe(PRESETS.daylight.palette.bg);
    expect(el.style.getPropertyValue('--nx-font-scale')).toBe('1.2');
    expect(el.dataset.scheme).toBe('light');
    expect(el.dataset.compact).toBe('true');
  });
  it('has eight distinct chart colours per scheme', () => {
    expect(new Set(SERIES_DARK).size).toBe(8);
    expect(new Set(SERIES_LIGHT).size).toBe(8);
  });
});
