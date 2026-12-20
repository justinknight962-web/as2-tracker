import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { mockInvoke } from '@/services/mock';

/** Renders with the same providers as main.tsx, against the preview backend. */
export function renderWithProviders(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}><TooltipProvider>{ui}</TooltipProvider></QueryClientProvider>) };
}

/** Creates a character in the preview backend and makes it active. */
export async function seedCharacter(name = 'Aria', server = 'Siel') {
  const c = (await mockInvoke('entity_save', { kind: 'characters', record: { name, className: 'Gladiator', level: 45, region: 'global', server, faction: '', notes: '', archived: false, sortOrder: 0, profileUrl: '', source: 'manual' } })) as { id: number };
  const s = (await mockInvoke('settings_get', {})) as Record<string, unknown>;
  await mockInvoke('settings_save', { settings: { ...s, onboarded: true, activeCharacterId: c.id } });
  return c;
}
