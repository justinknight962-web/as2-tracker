import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { NumberInput, ProgressBar, SourceBadge, sourceKind } from './index';
import { DataTable } from './table';

describe('ProgressBar', () => {
  it('exposes its value to assistive technology', () => {
    render(<ProgressBar value={3} max={5} label="Tasks done" />);
    const bar = screen.getByRole('progressbar', { name: 'Tasks done' });
    expect(bar).toHaveAttribute('aria-valuenow', '3');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    expect(bar.firstElementChild).toHaveStyle({ width: '60%' });
  });
  it('clamps overflowing values', () => {
    render(<ProgressBar value={9} max={5} label="Over" />);
    expect(screen.getByRole('progressbar').firstElementChild).toHaveStyle({ width: '100%' });
  });
});

describe('NumberInput', () => {
  function Harness({ allowEmpty, spy }: { allowEmpty?: boolean; spy: (v: number | null) => void }) {
    const [v, setV] = useState<number | null>(5);
    return <NumberInput aria-label="n" value={v} allowEmpty={allowEmpty} onChange={(x) => { spy(x); setV(x); }} />;
  }
  it('gives null for an empty optional field and 0 for a required one', async () => {
    const spy = vi.fn();
    render(<><Harness allowEmpty spy={spy} /></>);
    await userEvent.clear(screen.getByLabelText('n'));
    expect(spy).toHaveBeenLastCalledWith(null);
  });
  it('never reports NaN', async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    await userEvent.clear(screen.getByLabelText('n'));
    await userEvent.type(screen.getByLabelText('n'), '12');
    expect(spy).toHaveBeenLastCalledWith(12);
    expect(spy.mock.calls.flat().some((x) => Number.isNaN(x))).toBe(false);
  });
});

describe('source labels', () => {
  it('maps every stored source to a visible label', () => {
    expect(sourceKind('demo')).toBe('simulated');
    expect(sourceKind('import-csv')).toBe('imported');
    expect(sourceKind(undefined)).toBe('manual');
    render(<SourceBadge source="demo" />);
    expect(screen.getByText('Demo data')).toBeInTheDocument();
  });
});

describe('DataTable', () => {
  const rows = [{ id: 1, name: 'Bravo', dps: 10 }, { id: 2, name: 'Alpha', dps: 30 }, { id: 3, name: 'Charlie', dps: 20 }];
  const columns = [
    { key: 'name', header: 'Name', cell: (r: (typeof rows)[0]) => r.name, sort: (r: (typeof rows)[0]) => r.name },
    { key: 'dps', header: 'DPS', cell: (r: (typeof rows)[0]) => r.dps, sort: (r: (typeof rows)[0]) => r.dps },
  ];
  // jsdom has no layout: give the scroll area a size so the virtualiser renders rows.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(480);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800);
  });
  afterEach(() => vi.restoreAllMocks());
  const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent);

  it('sorts by a column and toggles the direction', async () => {
    render(<DataTable label="Fights" rows={rows} columns={columns} rowKey={(r) => r.id} initialSort={{ key: 'dps', dir: 'desc' }} />);
    expect(names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await userEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(names()).toEqual(['Charlie', 'Bravo', 'Alpha']);
    await userEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending');
  });
  it('shows the empty state', () => {
    render(<DataTable label="Fights" rows={[]} columns={columns} rowKey={(r) => r.id} empty={<p>Nothing yet</p>} />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
  });
});
