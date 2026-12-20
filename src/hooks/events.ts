/** Connects backend events to the query cache and stores. Used by every window. */
import { useEffect, useLayoutEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { listen } from '@/services/ipc';
import { invalidateKinds, keys } from './data';
import { useCombat } from '@/stores/combat';
import { useUi, type SectionId, SECTION_IDS } from '@/stores/ui';
import type { LiveSnapshot } from '@/bindings/LiveSnapshot';
import type { AppSettings } from '@/bindings/AppSettings';
import type { DataChanged } from '@/bindings/DataChanged';
import type { OverlayState } from '@/bindings/OverlayState';
import { applyTheme } from '@/utils/theme';
import { setFormatPrefs } from '@/utils/format';
import { api } from '@/services/api';

interface NewNotification { id: number; category: string; title: string; body: string; sound?: boolean }

/** A short, quiet two-tone chime generated in the browser (no audio files). */
export function playChime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.12);
      o.stop(ctx.currentTime + i * 0.12 + 0.3);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* audio is optional */
  }
}

export function useBackendEvents(opts: { main: boolean }) {
  const qc = useQueryClient();
  const setSnapshot = useCombat((s) => s.set);
  useEffect(() => {
    const offs: Promise<() => void>[] = [
      listen<DataChanged>('data://changed', (p) => invalidateKinds(qc, p.kinds)),
      listen<LiveSnapshot>('combat://snapshot', setSnapshot),
      listen<AppSettings>('settings://changed', (s) => {
        qc.setQueryData(keys.settings, s);
        void qc.invalidateQueries({ queryKey: keys.reset });
      }),
      listen<OverlayState>('overlay://state', (s) => qc.setQueryData(keys.overlay, s)),
      listen('notifications://changed', () => void qc.invalidateQueries({ queryKey: keys.notifications })),
    ];
    if (opts.main) {
      offs.push(
        listen<NewNotification>('notifications://new', (n) => {
          void qc.invalidateQueries({ queryKey: keys.notifications });
          useUi.getState().toast({ tone: 'info', title: n.title, body: n.body });
          if (n.sound) playChime();
        }),
        listen<string>('app://navigate', (s) => {
          if ((SECTION_IDS as string[]).includes(s)) useUi.getState().navigate(s as SectionId);
        }),
      );
    }
    // Initial snapshot so pages render before the first push arrives.
    api.combatSnapshot().then(setSnapshot).catch(() => {});
    return () => {
      offs.forEach((p) => void p.then((off) => off()));
    };
  }, [qc, setSnapshot, opts.main]);
}

/** Applies the theme and format preferences whenever settings change. */
export function useApplySettings(settings: AppSettings | undefined) {
  // Format preferences are plain module state read during render, so they are
  // set before children render (idempotent).
  if (settings) setFormatPrefs({ numberFormat: settings.numberFormat, dateFormat: settings.dateFormat, displayTimeZone: settings.displayTimeZone });
  useLayoutEffect(() => {
    if (!settings) return;
    applyTheme(settings.theme);
    document.documentElement.lang = settings.language || 'en';
  }, [settings]);
}
