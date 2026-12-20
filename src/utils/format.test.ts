import { afterEach, describe, expect, it } from 'vitest';
import { countdown, dateTime, duration, fromLocalInput, hours, kina, num, pct, setFormatPrefs, toLocalInput } from './format';

afterEach(() => setFormatPrefs({ numberFormat: 'locale', dateFormat: 'locale', displayTimeZone: 'system' }));

describe('numbers', () => {
  it('shows a dash for missing or invalid values', () => {
    expect(num(null)).toBe('–');
    expect(num(Number.NaN)).toBe('–');
    expect(pct(undefined)).toBe('–');
    expect(kina(null)).toBe('–');
  });
  it('follows the number format setting', () => {
    setFormatPrefs({ numberFormat: 'plain', dateFormat: 'iso', displayTimeZone: 'UTC' });
    expect(num(1234.5, 1)).toBe('1234.5');
    setFormatPrefs({ numberFormat: 'compact', dateFormat: 'iso', displayTimeZone: 'UTC' });
    expect(num(12_345)).not.toBe('12345');
    expect(num(999)).toBe(new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(999));
  });
  it('formats percentages', () => {
    expect(pct(0.256, 1)).toBe('25.6%');
  });
});

describe('dates and times', () => {
  it('formats dates in the chosen zone and format', () => {
    setFormatPrefs({ numberFormat: 'locale', dateFormat: 'iso', displayTimeZone: 'Asia/Seoul' });
    expect(dateTime('2026-03-01T15:30:00Z')).toBe('2026-03-02 00:30');
    setFormatPrefs({ numberFormat: 'locale', dateFormat: 'dmy', displayTimeZone: 'UTC' });
    expect(dateTime('2026-03-01T15:30:05Z', { seconds: true })).toBe('01/03/2026 15:30:05');
    setFormatPrefs({ numberFormat: 'locale', dateFormat: 'mdy', displayTimeZone: 'UTC' });
    expect(dateTime('2026-03-01T15:30:00Z', { dateOnly: true })).toBe('03/01/2026');
    expect(dateTime('not a date')).toBe('–');
  });
  it('formats durations', () => {
    expect(duration(65_000)).toBe('1:05');
    expect(duration(3_725_000)).toBe('1:02:05');
    expect(duration(-5)).toBe('0:00');
  });
  it('formats countdowns', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(countdown('2026-01-02T03:04:00Z', now)).toBe('1d 3h 04m');
    expect(countdown('2026-01-01T02:05:00Z', now)).toBe('2h 05m');
    expect(countdown('2026-01-01T00:01:09Z', now)).toBe('1m 09s');
    expect(countdown('2025-12-31T00:00:00Z', now)).toBe('now');
  });
  it('formats hours', () => {
    expect(hours(0.5)).toBe('30 min');
    expect(hours(2.25)).toBe('2.3 h');
  });
  it('round-trips datetime-local input values', () => {
    const iso = '2026-05-04T03:02:00.000Z';
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(fromLocalInput('')).toBeNull();
  });
});
