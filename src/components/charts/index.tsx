/**
 * Chart building blocks. Rules (see docs/ARCHITECTURE.md, "Charts"):
 * fixed series colour order from the validated palette, one y-axis per chart,
 * a legend whenever there are two or more series, tooltips on hover,
 * 2px lines, text in theme text colours, and a table view of the same data.
 * Colour-blind mode adds dash patterns as a second channel.
 */
import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table2, LineChart as LineIcon } from 'lucide-react';
import { useSettings } from '@/hooks/data';
import { DASHES, resolvePalette, seriesColors } from '@/utils/theme';
import { Button, Card, CardTitle } from '@/components/ui';
import { num } from '@/utils/format';

export interface Series {
  key: string;
  label: string;
}

export function useChartTheme() {
  const { data } = useSettings();
  const theme = data?.theme ?? { preset: 'nexus', accent: '#D4AF37', fontScale: 1, reducedMotion: false, colorblindCharts: false, compact: false };
  const p = resolvePalette(theme);
  return {
    colors: seriesColors(p.scheme),
    dashes: theme.colorblindCharts ? DASHES : null,
    text: p.text,
    muted: p.muted,
    grid: p.border,
    surface: p.panel,
    animate: !theme.reducedMotion,
  };
}

const tooltipStyle = (t: ReturnType<typeof useChartTheme>) => ({
  contentStyle: { background: t.surface, border: `1px solid ${t.grid}`, borderRadius: 6, color: t.text, fontSize: 12 },
  labelStyle: { color: t.muted },
  itemStyle: { color: t.text },
});

export function LineSeriesChart({ data, x, series, height = 240, xFormat, yFormat = (v: number) => num(v), xLabel }: {
  data: Record<string, unknown>[];
  x: string;
  series: Series[];
  height?: number;
  xFormat?: (v: number) => string;
  yFormat?: (v: number) => string;
  xLabel?: string;
}) {
  const t = useChartTheme();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: xLabel ? 16 : 4, left: 4 }}>
          <CartesianGrid stroke={t.grid} strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey={x} stroke={t.grid} tick={{ fill: t.muted, fontSize: 11 }} tickFormatter={xFormat} label={xLabel ? { value: xLabel, position: 'insideBottom', offset: -8, fill: t.muted, fontSize: 11 } : undefined} />
          <YAxis stroke={t.grid} tick={{ fill: t.muted, fontSize: 11 }} tickFormatter={yFormat} width={64} />
          <Tooltip {...tooltipStyle(t)} formatter={(v) => yFormat(Number(v))} labelFormatter={(v) => (xFormat ? xFormat(Number(v)) : String(v))} />
          {series.length > 1 && <Legend wrapperStyle={{ color: t.text, fontSize: 12 }} />}
          {series.map((s, i) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={t.colors[i % t.colors.length]} strokeWidth={2} strokeDasharray={t.dashes?.[i]} dot={false} isAnimationActive={t.animate} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarSeriesChart({ data, x, series, height = 240, yFormat = (v: number) => num(v), horizontal = false }: {
  data: Record<string, unknown>[];
  x: string;
  series: Series[];
  height?: number;
  yFormat?: (v: number) => string;
  horizontal?: boolean;
}) {
  const t = useChartTheme();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <CartesianGrid stroke={t.grid} strokeDasharray="2 4" vertical={horizontal} horizontal={!horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" stroke={t.grid} tick={{ fill: t.muted, fontSize: 11 }} tickFormatter={yFormat} />
              <YAxis type="category" dataKey={x} stroke={t.grid} tick={{ fill: t.text, fontSize: 11 }} width={120} />
            </>
          ) : (
            <>
              <XAxis dataKey={x} stroke={t.grid} tick={{ fill: t.muted, fontSize: 11 }} />
              <YAxis stroke={t.grid} tick={{ fill: t.muted, fontSize: 11 }} tickFormatter={yFormat} width={64} />
            </>
          )}
          <Tooltip {...tooltipStyle(t)} cursor={{ fill: t.grid, opacity: 0.3 }} formatter={(v) => yFormat(Number(v))} />
          {series.length > 1 && <Legend wrapperStyle={{ color: t.text, fontSize: 12 }} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={t.colors[i % t.colors.length]} radius={2} maxBarSize={28} isAnimationActive={t.animate} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Card with a chart and a "table" toggle that shows the same numbers. */
export function ChartCard({ title, children, table, action, empty }: {
  title: string;
  children: ReactNode;
  table: { columns: string[]; rows: (string | number)[][] };
  action?: ReactNode;
  empty?: boolean;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card>
      <CardTitle
        action={
          <div className="flex items-center gap-1">
            {action}
            <Button size="sm" variant="ghost" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)} disabled={empty}>
              {asTable ? <LineIcon /> : <Table2 />}
              {asTable ? 'Chart' : 'Table'}
            </Button>
          </div>
        }
      >
        {title}
      </CardTitle>
      {empty ? (
        <p className="py-8 text-center text-sm text-muted">No data yet.</p>
      ) : asTable ? (
        <div className="max-h-72 overflow-auto rounded border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-panel text-xs text-muted">
              <tr>{table.columns.map((c) => <th key={c} className="px-3 py-1.5 text-left font-medium">{c}</th>)}</tr>
            </thead>
            <tbody className="tabular">
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line/60">
                  {r.map((v, j) => <td key={j} className="px-3 py-1">{typeof v === 'number' ? num(v, Number.isInteger(v) ? 0 : 1) : v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </Card>
  );
}
