/**
 * English strings for navigation and shared labels. Only English ships in
 * this version; the structure allows adding other languages later
 * (see docs/ROADMAP.md). Page body text is still inline in components.
 */
import type { SectionId } from '@/stores/ui';

export const sections: Record<SectionId, { label: string; description: string }> = {
  dashboard: { label: 'Dashboard', description: 'Your day at a glance. Rearrange, resize or hide cards.' },
  dps: { label: 'Live DPS Meter', description: 'Damage meter for the current fight.' },
  history: { label: 'Combat History', description: 'Saved and imported encounters.' },
  quests: { label: 'Quest Tracker', description: 'Quests and objectives you track by hand.' },
  map: { label: 'Interactive Map', description: 'Your own markers on your own map images.' },
  pets: { label: 'Pet Tracker', description: 'Pets owned, wanted and the time they take.' },
  collections: { label: 'Collections', description: 'Cubes, codex entries and other collections.' },
  bosses: { label: 'Boss Tracker', description: 'Boss sightings and estimated respawns.' },
  dungeons: { label: 'Dungeon Tracker', description: 'Runs, entries left and clear times.' },
  farming: { label: 'Farming Tracker', description: 'Sessions, loot and Kina per hour.' },
  economy: { label: 'Economy', description: 'Prices, trades and crafting checks.' },
  characters: { label: 'Character Profiles', description: 'Every character on your account.' },
  builds: { label: 'Build Planner', description: 'Gear and skill plans, compared side by side.' },
  tasks: { label: 'Daily & Weekly Tasks', description: 'Checklists that reset on schedule.' },
  overlays: { label: 'Overlay Manager', description: 'In-game overlay windows and profiles.' },
  settings: { label: 'Settings', description: 'Preferences, data, privacy and diagnostics.' },
};

export const overlayKinds: Record<string, string> = {
  dps: 'DPS meter',
  quests: 'Quests',
  farming: 'Farming',
  bosses: 'Boss timers',
  daily: 'Daily tasks',
  dungeons: 'Dungeons',
  personal: 'Personal stats',
  collections: 'Collections',
};

export const shortcutActions: Record<string, string> = {
  toggleDps: 'Show or hide the DPS overlay',
  toggleQuests: 'Show or hide the quest overlay',
  toggleFarming: 'Show or hide the farming overlay',
  toggleMap: 'Open the map in the main window',
  toggleEdit: 'Turn overlay edit mode on or off',
  resetCombat: 'Save and reset the current fight',
  hideAll: 'Hide or restore all overlays',
};

export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const DISCLAIMER = 'AS2 Tracker is an unofficial fan-made tool. It is not affiliated with or endorsed by NCSOFT. AION is a trademark of NCSOFT Corporation.';
