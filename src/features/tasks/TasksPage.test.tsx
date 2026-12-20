import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockReset } from '@/services/mock';
import { renderWithProviders, seedCharacter } from '@/tests/render';
import TasksPage from './TasksPage';

beforeEach(() => mockReset());

describe('Daily & weekly tasks', () => {
  it('asks for a character first', async () => {
    renderWithProviders(<TasksPage />);
    expect(await screen.findByText('No active character')).toBeInTheDocument();
  });

  it('counts progress up and down and marks tasks done', async () => {
    await seedCharacter('Aria');
    renderWithProviders(<TasksPage />);
    const add = await screen.findByRole('button', { name: 'Add one to Nightmare' });
    await userEvent.click(add);
    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add one to Nightmare' }));
    expect(await screen.findByRole('button', { name: 'Mark Nightmare not done' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Add one to Nightmare' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Mark Nightmare not done' }));
    expect(await screen.findByRole('button', { name: 'Mark Nightmare done' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('labels community data and the unconfirmed reset schedule', async () => {
    await seedCharacter('Aria');
    renderWithProviders(<TasksPage />);
    expect(await screen.findByText('Reset schedule not confirmed')).toBeInTheDocument();
    const duty = (await screen.findByText('Duty Missions')).closest('li')!;
    expect(within(duty).getByText('Server-wide')).toBeInTheDocument();
    expect(within(duty).getByText('Community, unverified')).toBeInTheDocument();
  });
});
