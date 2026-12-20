import type { EntityKind } from '@/bindings/EntityKind';
import type { ListFilter } from '@/bindings/ListFilter';
import type { Character } from '@/bindings/Character';
import type { CharacterStat } from '@/bindings/CharacterStat';
import type { Build } from '@/bindings/Build';
import type { BuildItem } from '@/bindings/BuildItem';
import type { Encounter } from '@/bindings/Encounter';
import type { Quest } from '@/bindings/Quest';
import type { QuestObjective } from '@/bindings/QuestObjective';
import type { MapRegion } from '@/bindings/MapRegion';
import type { MapMarker } from '@/bindings/MapMarker';
import type { Pet } from '@/bindings/Pet';
import type { PetAttempt } from '@/bindings/PetAttempt';
import type { Collection } from '@/bindings/Collection';
import type { CollectionItem } from '@/bindings/CollectionItem';
import type { Boss } from '@/bindings/Boss';
import type { BossObservation } from '@/bindings/BossObservation';
import type { Dungeon } from '@/bindings/Dungeon';
import type { DungeonRun } from '@/bindings/DungeonRun';
import type { FarmingSession } from '@/bindings/FarmingSession';
import type { FarmingLoot } from '@/bindings/FarmingLoot';
import type { FarmingExpense } from '@/bindings/FarmingExpense';
import type { MarketItem } from '@/bindings/MarketItem';
import type { MarketPrice } from '@/bindings/MarketPrice';
import type { Transaction } from '@/bindings/Transaction';
import type { DailyTask } from '@/bindings/DailyTask';
import { call } from './ipc';

/** Maps each entity kind to its generated record type. */
export interface EntityMap {
  characters: Character; characterStats: CharacterStat; builds: Build; buildItems: BuildItem; encounters: Encounter;
  quests: Quest; questObjectives: QuestObjective; mapRegions: MapRegion; mapMarkers: MapMarker; pets: Pet;
  petAttempts: PetAttempt; collections: Collection; collectionItems: CollectionItem; bosses: Boss;
  bossObservations: BossObservation; dungeons: Dungeon; dungeonRuns: DungeonRun; farmingSessions: FarmingSession;
  farmingLoot: FarmingLoot; farmingExpenses: FarmingExpense; marketItems: MarketItem; marketPrices: MarketPrice;
  transactions: Transaction; dailyTasks: DailyTask;
}

// Compile-time check that the map covers exactly the backend's kinds.
const _kinds: Record<EntityKind, true> = {
  characters: true, characterStats: true, builds: true, buildItems: true, encounters: true, quests: true,
  questObjectives: true, mapRegions: true, mapMarkers: true, pets: true, petAttempts: true, collections: true,
  collectionItems: true, bosses: true, bossObservations: true, dungeons: true, dungeonRuns: true,
  farmingSessions: true, farmingLoot: true, farmingExpenses: true, marketItems: true, marketPrices: true,
  transactions: true, dailyTasks: true,
} satisfies Record<keyof EntityMap, true>;
export const ENTITY_KINDS = Object.keys(_kinds) as EntityKind[];

export type Draft<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'> & { id?: number | null };

export const entities = {
  list: <K extends EntityKind>(kind: K, filter: ListFilter = {}) => call<EntityMap[K][]>('entity_list', { kind, filter }),
  get: <K extends EntityKind>(kind: K, id: number) => call<EntityMap[K]>('entity_get', { kind, id }),
  save: <K extends EntityKind>(kind: K, record: Draft<EntityMap[K]>) => call<EntityMap[K]>('entity_save', { kind, record }),
  saveMany: <K extends EntityKind>(kind: K, records: Draft<EntityMap[K]>[]) => call<EntityMap[K][]>('entity_save_many', { kind, records }),
  remove: (kind: EntityKind, id: number) => call<void>('entity_delete', { kind, id }),
};
