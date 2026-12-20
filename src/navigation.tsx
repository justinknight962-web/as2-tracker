/** Sidebar sections, their icons and lazily loaded pages. */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import {
  BookOpen, CalendarCheck, Coins, Gauge, History, LayoutDashboard, Layers, Map, PawPrint, Settings, Shield, Skull,
  Swords, Sprout, Trophy, Users, type LucideIcon,
} from 'lucide-react';
import type { SectionId } from '@/stores/ui';

export interface NavItem {
  id: SectionId;
  icon: LucideIcon;
  group: 'Overview' | 'Combat' | 'Progress' | 'Activities' | 'Account' | 'App';
  page: LazyExoticComponent<ComponentType>;
}

export const NAV: NavItem[] = [
  { id: 'dashboard', icon: LayoutDashboard, group: 'Overview', page: lazy(() => import('@/features/dashboard/DashboardPage')) },
  { id: 'dps', icon: Gauge, group: 'Combat', page: lazy(() => import('@/features/combat/LiveDpsPage')) },
  { id: 'history', icon: History, group: 'Combat', page: lazy(() => import('@/features/combat/HistoryPage')) },
  { id: 'quests', icon: BookOpen, group: 'Progress', page: lazy(() => import('@/features/quests/QuestsPage')) },
  { id: 'map', icon: Map, group: 'Progress', page: lazy(() => import('@/features/map/MapPage')) },
  { id: 'pets', icon: PawPrint, group: 'Progress', page: lazy(() => import('@/features/pets/PetsPage')) },
  { id: 'collections', icon: Trophy, group: 'Progress', page: lazy(() => import('@/features/collections/CollectionsPage')) },
  { id: 'bosses', icon: Skull, group: 'Activities', page: lazy(() => import('@/features/bosses/BossesPage')) },
  { id: 'dungeons', icon: Swords, group: 'Activities', page: lazy(() => import('@/features/dungeons/DungeonsPage')) },
  { id: 'farming', icon: Sprout, group: 'Activities', page: lazy(() => import('@/features/farming/FarmingPage')) },
  { id: 'economy', icon: Coins, group: 'Activities', page: lazy(() => import('@/features/economy/EconomyPage')) },
  { id: 'characters', icon: Users, group: 'Account', page: lazy(() => import('@/features/characters/CharactersPage')) },
  { id: 'builds', icon: Shield, group: 'Account', page: lazy(() => import('@/features/builds/BuildsPage')) },
  { id: 'tasks', icon: CalendarCheck, group: 'Account', page: lazy(() => import('@/features/tasks/TasksPage')) },
  { id: 'overlays', icon: Layers, group: 'App', page: lazy(() => import('@/features/overlays/OverlayManagerPage')) },
  { id: 'settings', icon: Settings, group: 'App', page: lazy(() => import('@/features/settings/SettingsPage')) },
];
