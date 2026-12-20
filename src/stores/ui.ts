/** UI-only state: navigation, toasts, confirmation dialogs, command palette. */
import { create } from 'zustand';
import { toAppError, recoveryHint } from '@/services/ipc';

export type SectionId =
  | 'dashboard' | 'dps' | 'history' | 'quests' | 'map' | 'pets' | 'collections' | 'bosses' | 'dungeons'
  | 'farming' | 'economy' | 'characters' | 'builds' | 'tasks' | 'overlays' | 'settings';

export const SECTION_IDS: SectionId[] = [
  'dashboard', 'dps', 'history', 'quests', 'map', 'pets', 'collections', 'bosses', 'dungeons',
  'farming', 'economy', 'characters', 'builds', 'tasks', 'overlays', 'settings',
];

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  body?: string;
}

export interface ConfirmRequest {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  /** When set, the user must type this text before confirming. */
  typeToConfirm?: string;
  resolve: (ok: boolean) => void;
}

interface UiState {
  section: SectionId;
  /** Extra route detail after the section, e.g. an encounter id. */
  detail: string | null;
  sidebarCollapsed: boolean;
  paletteOpen: boolean;
  notificationsOpen: boolean;
  toasts: Toast[];
  confirmRequest: ConfirmRequest | null;
  navigate: (section: SectionId, detail?: string | null) => void;
  syncFromHash: () => void;
  toggleSidebar: () => void;
  setPalette: (open: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
  confirm: (r: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>;
  closeConfirm: (ok: boolean) => void;
}

function parseHash(hash: string): { section: SectionId; detail: string | null } {
  const [, s, ...rest] = hash.replace(/^#/, '').split('/');
  const section = (SECTION_IDS as string[]).includes(s) ? (s as SectionId) : 'dashboard';
  return { section, detail: rest.length ? decodeURIComponent(rest.join('/')) : null };
}

let toastSeq = 0;
const SIDEBAR_KEY = 'as2-tracker.sidebar-collapsed';

export const useUi = create<UiState>((set, get) => ({
  ...parseHash(typeof location !== 'undefined' ? location.hash : ''),
  sidebarCollapsed: typeof localStorage !== 'undefined' && localStorage.getItem(SIDEBAR_KEY) === '1',
  paletteOpen: false,
  notificationsOpen: false,
  toasts: [],
  confirmRequest: null,
  navigate: (section, detail = null) => {
    const hash = `#/${section}${detail ? '/' + encodeURIComponent(detail) : ''}`;
    if (location.hash !== hash) history.pushState(null, '', hash);
    set({ section, detail, paletteOpen: false });
  },
  syncFromHash: () => set(parseHash(location.hash)),
  toggleSidebar: () => {
    const v = !get().sidebarCollapsed;
    localStorage.setItem(SIDEBAR_KEY, v ? '1' : '0');
    set({ sidebarCollapsed: v });
  },
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),
  toast: (t) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...t, id }] }));
    setTimeout(() => get().dismiss(id), t.tone === 'danger' ? 9000 : 4500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  confirm: (r) =>
    new Promise<boolean>((resolve) => {
      get().confirmRequest?.resolve(false);
      set({ confirmRequest: { ...r, resolve } });
    }),
  closeConfirm: (ok) => {
    get().confirmRequest?.resolve(ok);
    set({ confirmRequest: null });
  },
}));

/** Shows an error toast with a recovery hint. Returns the normalised error. */
export function reportError(e: unknown, title = 'That did not work') {
  const err = toAppError(e);
  useUi.getState().toast({ tone: 'danger', title, body: `${err.message} ${recoveryHint(err)}` });
  return err;
}

export const toast = (t: Omit<Toast, 'id'>) => useUi.getState().toast(t);
export const confirmAction = (r: Omit<ConfirmRequest, 'resolve'>) => useUi.getState().confirm(r);
