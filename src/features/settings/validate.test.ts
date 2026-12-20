import { describe, expect, it } from 'vitest';
import { defaultSettings } from '@/services/mock';
import { validateSettings } from './SettingsPage';

describe('validateSettings', () => {
  it('accepts the defaults', () => {
    expect(validateSettings(defaultSettings())).toEqual([]);
  });
  it('reports each invalid value', () => {
    const s = defaultSettings();
    s.reset.dailyTime = '25:00';
    s.theme.accent = 'gold';
    s.combat.idleTimeoutS = 1;
    s.combat.peakWindowS = 0;
    s.backupsToKeep = 0;
    s.notifications.bossLeadMinutes = 2000;
    s.shortcuts[1].accelerator = s.shortcuts[0].accelerator;
    expect(validateSettings(s)).toEqual([
      'Daily reset must be HH:MM (24-hour).',
      'Accent colour must look like #D4AF37.',
      'Idle timeout must be 2–600 seconds.',
      'Peak window must be 1–120 seconds.',
      'Keep between 1 and 100 backups.',
      'Boss reminder must be 0–1440 minutes.',
      'Two shortcuts use the same keys.',
    ]);
  });
  it('ignores conflicts between disabled shortcuts', () => {
    const s = defaultSettings();
    s.shortcuts[1].accelerator = s.shortcuts[0].accelerator;
    s.shortcuts[1].enabled = false;
    expect(validateSettings(s)).toEqual([]);
  });
});
