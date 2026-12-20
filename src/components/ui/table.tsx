/**
 * Sortable, virtualised table. Only visible rows are rendered, so large
 * histories stay responsive.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Value used for sorting; omit to make the column unsortable. */
  sort?: (row: T) => number | string;
  align?: 'left' | 'right' | 'center';
  width?: string;
}

export function DataTable<T>({ rows, columns, rowKey, onRowClick, selected, height = 480, rowHeight = 38, initialSort, empty, label }: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (r: T) => string | number;
  onRowClick?: (r: T) => void;
  selected?: (r: T) => boolean;
  height?: number;
  rowHeight?: number;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  empty?: ReactNode;
  label: string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!sort || !col?.sort) return rows;
    const f = col.sort;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = f(a), y = f(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }, [rows, columns, sort]);
  const parent = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: sorted.length, getScrollElement: () => parent.current, estimateSize: () => rowHeight, overscan: 12, initialRect: { width: 1000, height } });
  const template = columns.map((c) => c.width ?? 'minmax(0,1fr)').join(' ');
  const align = (a?: string) => (a === 'right' ? 'justify-end text-right' : a === 'center' ? 'justify-center text-center' : '');

  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div role="table" aria-label={label} aria-rowcount={sorted.length + 1} className="overflow-hidden rounded-lg border border-line">
      <div role="row" className="grid border-b border-line bg-panel text-xs font-medium text-muted" style={{ gridTemplateColumns: template }}>
        {columns.map((c) => (
          <div key={c.key} role="columnheader" aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('flex items-center px-3 py-2', align(c.align))}>
            {c.sort ? (
              <button
                className="inline-flex items-center gap-1 hover:text-fg"
                onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'desc' }))}
              >
                {c.header}
                {sort?.key === c.key && (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
              </button>
            ) : (
              c.header
            )}
          </div>
        ))}
      </div>
      <div ref={parent} className="overflow-y-auto" style={{ maxHeight: height }}>
        <div role="rowgroup" style={{ height: v.getTotalSize(), position: 'relative' }}>
          {v.getVirtualItems().map((vi) => {
            const r = sorted[vi.index];
            const isSel = selected?.(r);
            return (
              <div
                key={rowKey(r)}
                role="row"
                aria-rowindex={vi.index + 2}
                aria-selected={isSel || undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick(r); } } : undefined}
                className={cn('absolute left-0 grid w-full items-center border-b border-line/60 text-sm', onRowClick && 'cursor-pointer hover:bg-hover', isSel && 'bg-accent/10')}
                style={{ top: vi.start, height: vi.size, gridTemplateColumns: template }}
              >
                {columns.map((c) => (
                  <div key={c.key} role="cell" className={cn('flex min-w-0 items-center truncate px-3', align(c.align))}>
                    {c.cell(r)}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
