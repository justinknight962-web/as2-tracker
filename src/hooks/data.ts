/** TanStack Query hooks over the typed backend API. */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { entities, type Draft, type EntityMap } from '@/services/entities';
import type { EntityKind } from '@/bindings/EntityKind';
import type { ListFilter } from '@/bindings/ListFilter';
import type { AppSettings } from '@/bindings/AppSettings';
import type { Character } from '@/bindings/Character';
import { reportError } from '@/stores/ui';

export const keys = {
  entity: (kind: EntityKind, filter?: ListFilter): readonly unknown[] => (filter ? ['entity', kind, filter] : ['entity', kind]),
  settings: ['settings'] as const,
  reset: ['reset-state'] as const,
  tasks: ['tasks'] as const,
  notifications: ['notifications'] as const,
  overlay: ['overlay'] as const,
  encounter: (id: number) => ['encounter', id] as const,
};

/** Invalidates every query that depends on the changed tables. */
export function invalidateKinds(qc: QueryClient, kinds: string[]) {
  if (kinds.includes('*')) {
    void qc.invalidateQueries();
    return;
  }
  for (const k of kinds) {
    void qc.invalidateQueries({ queryKey: ['entity', k] });
    if (['taskProgress', 'dailyTasks', 'characters'].includes(k)) void qc.invalidateQueries({ queryKey: keys.tasks });
    if (k === 'encounters') void qc.invalidateQueries({ queryKey: ['encounter'] });
  }
}

export function useList<K extends EntityKind>(kind: K, filter: ListFilter = {}, enabled = true) {
  return useQuery({ queryKey: keys.entity(kind, filter), queryFn: () => entities.list(kind, filter), enabled });
}

export function useSave<K extends EntityKind>(kind: K, opts: { silent?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (record: Draft<EntityMap[K]>) => entities.save(kind, record),
    onSuccess: () => invalidateKinds(qc, [kind]),
    onError: (e) => {
      if (!opts.silent) reportError(e, 'Could not save');
    },
  });
}

export function useSaveMany<K extends EntityKind>(kind: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (records: Draft<EntityMap[K]>[]) => entities.saveMany(kind, records),
    onSuccess: () => invalidateKinds(qc, [kind]),
    onError: (e) => reportError(e, 'Could not save'),
  });
}

export function useRemove(kind: EntityKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => entities.remove(kind, id),
    onSuccess: () => invalidateKinds(qc, [kind]),
    onError: (e) => reportError(e, 'Could not delete'),
  });
}

export function useSettings() {
  return useQuery({ queryKey: keys.settings, queryFn: api.settings, staleTime: Infinity });
}

/** Saves a changed copy of the settings. Optimistic, rolled back on error. */
export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (next: AppSettings) => api.saveSettings(next),
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: keys.settings });
      const prev = qc.getQueryData<AppSettings>(keys.settings);
      qc.setQueryData(keys.settings, next);
      return { prev };
    },
    onError: (e, _next, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.settings, ctx.prev);
      reportError(e, 'Settings were not saved');
    },
    onSuccess: (saved) => {
      qc.setQueryData(keys.settings, saved);
      void qc.invalidateQueries({ queryKey: keys.reset });
      void qc.invalidateQueries({ queryKey: keys.tasks });
    },
  });
}

/** Convenience: apply a change function to the current settings and save. */
export function usePatchSettings() {
  const { data } = useSettings();
  const m = useUpdateSettings();
  return {
    pending: m.isPending,
    patch: (fn: (s: AppSettings) => AppSettings) => {
      if (data) m.mutate(fn(structuredClone(data)));
    },
    patchAsync: async (fn: (s: AppSettings) => AppSettings) => (data ? m.mutateAsync(fn(structuredClone(data))) : undefined),
  };
}

export function useCharacters(includeArchived = false) {
  const q = useList('characters');
  const data = (q.data ?? []).filter((c) => includeArchived || !c.archived).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  return { ...q, data };
}

/** The selected character, or null when none exists or the saved one was deleted. */
export function useActiveCharacter(): { character: Character | null; id: number | null; setActive: (id: number | null) => void; loading: boolean } {
  const { data: settings } = useSettings();
  const { data: chars, isLoading } = useCharacters();
  const { patch } = usePatchSettings();
  const wanted = settings?.activeCharacterId ?? null;
  const character = chars.find((c) => c.id === wanted) ?? null;
  return {
    character,
    id: character?.id ?? null,
    loading: isLoading || !settings,
    setActive: (id) => patch((s) => ({ ...s, activeCharacterId: id })),
  };
}

export function useResetState() {
  const q = useQuery({ queryKey: keys.reset, queryFn: api.resetState, refetchInterval: 60_000 });
  // Refetch right after a reset passes so period keys roll over on time.
  useEffect(() => {
    if (!q.data) return;
    const next = Math.min(Date.parse(q.data.dailyNext), Date.parse(q.data.weeklyNext)) - Date.now();
    if (next <= 0 || next > 2 ** 31 - 1) return;
    const t = setTimeout(() => void q.refetch(), next + 1500);
    return () => clearTimeout(t);
  }, [q.data, q]);
  return q;
}

export function useTaskBoard(characterId: number | null) {
  return useQuery({ queryKey: [...keys.tasks, 'board', characterId], queryFn: () => api.tasksBoard(characterId!), enabled: characterId != null });
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
