/** Typed wrappers for every backend command (see src-tauri/src/commands). */
import { call } from './ipc';
import type { AppInfo } from '@/bindings/AppInfo';
import type { Diagnostics } from '@/bindings/Diagnostics';
import type { ProviderInfo } from '@/bindings/ProviderInfo';
import type { AppSettings } from '@/bindings/AppSettings';
import type { ResetState } from '@/bindings/ResetState';
import type { NotificationItem } from '@/bindings/NotificationItem';
import type { ShortcutStatus } from '@/bindings/ShortcutStatus';
import type { TaskBoardRow } from '@/bindings/TaskBoardRow';
import type { CharacterProgress } from '@/bindings/CharacterProgress';
import type { TaskHistoryRow } from '@/bindings/TaskHistoryRow';
import type { LiveSnapshot } from '@/bindings/LiveSnapshot';
import type { EncounterDetail } from '@/bindings/EncounterDetail';
import type { CombatEvent } from '@/bindings/CombatEvent';
import type { ImportPreview } from '@/bindings/ImportPreview';
import type { OverlayState } from '@/bindings/OverlayState';
import type { OverlayProfile } from '@/bindings/OverlayProfile';
import type { OverlayWidget } from '@/bindings/OverlayWidget';
import type { MonitorInfo } from '@/bindings/MonitorInfo';
import type { BackupInfo } from '@/bindings/BackupInfo';
import type { BackupPreview } from '@/bindings/BackupPreview';
import type { CsvImportResult } from '@/bindings/CsvImportResult';

export const api = {
  appInfo: () => call<AppInfo>('app_info'),
  diagnostics: () => call<Diagnostics>('diagnostics'),
  logError: (source: string, message: string) => call<void>('log_frontend_error', { source, message }),
  providers: () => call<ProviderInfo[]>('providers_list'),
  settings: () => call<AppSettings>('settings_get'),
  saveSettings: (settings: AppSettings) => call<AppSettings>('settings_save', { settings }),
  resetSettings: () => call<AppSettings>('settings_reset'),
  resetState: () => call<ResetState>('reset_state'),
  resetFromCountdown: (minutes: number, timeZone: string) => call<string>('reset_from_countdown', { minutes, timeZone }),
  timeZones: () => call<string[]>('time_zones'),
  notifications: (limit = 200) => call<NotificationItem[]>('notifications_list', { limit }),
  markRead: (id?: number) => call<void>('notifications_mark_read', { id: id ?? null }),
  clearNotifications: () => call<number>('notifications_clear'),
  notify: (category: 'farmingGoal' | 'collection' | 'system', title: string, body: string, key: string) =>
    call<boolean>('notify_event', { category, title, body, key }),
  testNotification: () => call<boolean>('notification_test'),
  shortcutStatus: () => call<ShortcutStatus[]>('shortcuts_status'),
  openExternal: (url: string) => call<void>('open_external', { url }),
  showMain: () => call<void>('show_main'),

  tasksBoard: (characterId: number) => call<TaskBoardRow[]>('tasks_board', { characterId }),
  tasksSetCount: (taskId: number, characterId: number, count: number) => call<TaskBoardRow>('tasks_set_count', { taskId, characterId, count }),
  tasksReset: (characterId: number, includeShared: boolean) => call<number>('tasks_reset', { characterId, includeShared }),
  tasksOverview: () => call<CharacterProgress[]>('tasks_overview'),
  tasksHistory: (days: number) => call<TaskHistoryRow[]>('tasks_history', { days }),

  combatSnapshot: () => call<LiveSnapshot>('combat_snapshot'),
  combatStart: (name?: string) => call<void>('combat_start', { name: name ?? null }),
  combatStop: () => call<number | null>('combat_stop'),
  combatPause: (paused: boolean) => call<boolean>('combat_pause', { paused }),
  combatReset: (save: boolean) => call<number | null>('combat_reset', { save }),
  combatDemo: (enabled: boolean) => call<void>('combat_demo', { enabled }),
  encounterDetail: (id: number) => call<EncounterDetail>('encounter_detail', { id }),
  encounterEvents: (id: number, offset: number, limit: number) => call<CombatEvent[]>('encounter_events', { id, offset, limit }),
  encountersExport: (ids: number[], path: string, format: 'json' | 'csv' | 'summary-csv') => call<number>('encounters_export', { ids, path, format }),
  combatImportPreview: (path: string) => call<ImportPreview>('combat_import_preview', { path }),
  combatImportCommit: (path: string) => call<number[]>('combat_import_commit', { path }),
  combatApplyRetention: () => call<number>('combat_apply_retention'),

  overlayState: () => call<OverlayState>('overlay_state'),
  overlayProfiles: () => call<OverlayProfile[]>('overlay_profiles'),
  overlaySaveWidget: (widget: OverlayWidget) => call<void>('overlay_save_widget', { widget }),
  overlayToggle: (kind: string, show?: boolean) => call<boolean>('overlay_toggle', { kind, show: show ?? null }),
  overlayApplyProfile: (name: string) => call<void>('overlay_apply_profile', { name }),
  overlayCreateProfile: (name: string, copyFrom?: string) => call<void>('overlay_create_profile', { name, copyFrom: copyFrom ?? null }),
  overlayDeleteProfile: (name: string) => call<void>('overlay_delete_profile', { name }),
  overlayResetProfile: (name: string) => call<void>('overlay_reset_profile', { name }),
  overlaySetEdit: (enabled: boolean) => call<void>('overlay_set_edit', { enabled }),
  overlayHideAll: () => call<void>('overlay_hide_all'),
  overlayMonitors: () => call<MonitorInfo[]>('overlay_monitors'),
  overlayMoveToMonitor: (kind: string, monitor: number) => call<void>('overlay_move_to_monitor', { kind, monitor }),

  backupNow: () => call<string>('backup_now'),
  backups: () => call<BackupInfo[]>('backups_list'),
  backupRestore: (path: string) => call<string>('backup_restore', { path }),
  dataExport: (path: string) => call<void>('data_export', { path }),
  dataImportPreview: (path: string) => call<BackupPreview>('data_import_preview', { path }),
  dataImportCommit: (path: string) => call<number>('data_import_commit', { path }),
  settingsExport: (path: string) => call<void>('settings_export', { path }),
  settingsImport: (path: string) => call<AppSettings>('settings_import', { path }),
  characterExport: (id: number, path: string) => call<void>('character_export', { id, path }),
  characterImport: (path: string) => call<number>('character_import', { path }),
  buildExport: (id: number, path: string) => call<void>('build_export', { id, path }),
  buildImport: (path: string, characterId: number | null) => call<number>('build_import', { path, characterId }),
  marketImportCsv: (path: string) => call<CsvImportResult>('market_import_csv', { path }),
  farmingExportCsv: (path: string) => call<number>('farming_export_csv', { path }),
  mapImportImage: (path: string) => call<string>('map_import_image', { path }),
  mapImagePath: (file: string) => call<string>('map_image_path', { file }),
  logsExport: (path: string) => call<number>('logs_export', { path }),
};
