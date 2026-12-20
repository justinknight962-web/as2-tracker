/** Latest live/demo combat snapshot pushed by the backend. */
import { create } from 'zustand';
import type { LiveSnapshot } from '@/bindings/LiveSnapshot';

interface CombatState {
  snapshot: LiveSnapshot | null;
  set: (s: LiveSnapshot) => void;
}

export const useCombat = create<CombatState>((set) => ({
  snapshot: null,
  set: (snapshot) => set((cur) => (cur.snapshot && cur.snapshot.version === snapshot.version && cur.snapshot.summary.durationMs === snapshot.summary.durationMs ? cur : { snapshot })),
}));
