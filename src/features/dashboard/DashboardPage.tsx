import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, EyeOff, Maximize2, Minimize2, MoveHorizontal, MoveVertical, Plus, RotateCcw, Save, Settings2, Trash2 } from 'lucide-react';
import { PageHeader, Button, Card, Select, SourceBadge, Input, IconButton, Badge, type SourceKind } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useSettings, usePatchSettings } from '@/hooks/data';
import { useUi, confirmAction, toast } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { WIDGETS, type WidgetDef } from './widgets';
import { PRESETS, activeLayout, move, moveTo, normalize, resize, setVisible, upsertLayout } from './layouts';
import type { DashboardWidget } from '@/bindings/DashboardWidget';
import { cn } from '@/utils/cn';

const ROW = 168;

export default function DashboardPage() {
  const { data: settings } = useSettings();
  const { patch } = usePatchSettings();
  const [editing, setEditing] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [saveAs, setSaveAs] = useState<string | null>(null);
  if (!settings) return null;
  const layout = activeLayout(settings.dashboards, settings.activeDashboard);
  const widgets = layout.widgets;
  const hidden = widgets.filter((w) => !w.visible);

  const commit = (next: DashboardWidget[]) =>
    patch((s) => ({ ...s, dashboards: upsertLayout(s.dashboards, { name: layout.name, widgets: next }), activeDashboard: layout.name }));

  const names = settings.dashboards.length ? settings.dashboards.map((d) => d.name) : ['Default'];

  return (
    <div>
      <PageHeader
        title={sections.dashboard.label}
        description={sections.dashboard.description}
        actions={
          <>
            <label className="flex items-center gap-2 text-xs text-muted">
              Layout
              <Select aria-label="Dashboard layout" className="h-8 w-44" value={layout.name} onChange={(e) => patch((s) => ({ ...s, activeDashboard: e.target.value }))}>
                {names.map((n) => <option key={n}>{n}</option>)}
              </Select>
            </label>
            <Button variant={editing ? 'primary' : 'secondary'} size="sm" aria-pressed={editing} onClick={() => setEditing((v) => !v)}>
              {editing ? <Check /> : <Settings2 />} {editing ? 'Done' : 'Customise'}
            </Button>
          </>
        }
      />

      {editing && (
        <Card className="mb-4 flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm text-muted">Drag cards, or use the arrows. Sizes go from 1 to 3.</span>
          <Button size="sm" onClick={() => setSaveAs('')}><Save /> Save as new layout</Button>
          <Select aria-label="Apply a preset" className="h-7 w-48 text-xs" value="" onChange={(e) => { if (e.target.value) commit(normalize(PRESETS[e.target.value])); }}>
            <option value="">Apply a preset…</option>
            {Object.keys(PRESETS).map((p) => <option key={p}>{p}</option>)}
          </Select>
          <Button size="sm" onClick={async () => {
            if (await confirmAction({ title: 'Restore the default layout?', body: `"${layout.name}" will go back to the built-in default arrangement.`, confirmLabel: 'Restore' })) commit(normalize(PRESETS.Default));
          }}>
            <RotateCcw /> Restore default
          </Button>
          {settings.dashboards.length > 1 && (
            <Button size="sm" variant="ghost" onClick={async () => {
              if (await confirmAction({ title: `Delete layout "${layout.name}"?`, body: 'Other layouts are not affected.', danger: true, confirmLabel: 'Delete' })) {
                patch((s) => {
                  const rest = s.dashboards.filter((d) => d.name !== layout.name);
                  return { ...s, dashboards: rest, activeDashboard: rest[0]?.name ?? 'Default' };
                });
              }
            }}>
              <Trash2 /> Delete layout
            </Button>
          )}
          {hidden.length > 0 && (
            <div className="flex w-full flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs text-muted">Hidden:</span>
              {hidden.map((w) => (
                <Button key={w.id} size="sm" variant="ghost" onClick={() => commit(setVisible(widgets, w.id, true))}>
                  <Plus /> {WIDGETS[w.id as keyof typeof WIDGETS].title}
                </Button>
              ))}
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-flow-row-dense grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" style={{ gridAutoRows: `${ROW}px` }}>
        {widgets.filter((w) => w.visible).map((w, i, vis) => (
          <WidgetCard
            key={w.id}
            def={WIDGETS[w.id as keyof typeof WIDGETS]}
            w={w}
            editing={editing}
            first={i === 0}
            last={i === vis.length - 1}
            dragging={dragId === w.id}
            onDragStart={() => setDragId(w.id)}
            onDrop={() => { if (dragId) commit(moveTo(widgets, dragId, w.id)); setDragId(null); }}
            onDragEnd={() => setDragId(null)}
            onMove={(d) => commit(move(widgets, w.id, d))}
            onResize={(dim, d) => commit(resize(widgets, w.id, dim, d))}
            onHide={() => commit(setVisible(widgets, w.id, false))}
          />
        ))}
      </div>

      <Dialog
        open={saveAs != null}
        onOpenChange={(o) => !o && setSaveAs(null)}
        title="Save layout as"
        footer={
          <>
            <Button onClick={() => setSaveAs(null)}>Cancel</Button>
            <Button variant="primary" disabled={!saveAs?.trim() || names.includes(saveAs.trim()) || settings.dashboards.length >= 20} onClick={() => {
              const name = saveAs!.trim().slice(0, 60);
              patch((s) => ({ ...s, dashboards: upsertLayout(s.dashboards.length ? s.dashboards : [{ name: 'Default', widgets }], { name, widgets }), activeDashboard: name }));
              toast({ tone: 'success', title: `Saved layout "${name}"` });
              setSaveAs(null);
            }}>Save</Button>
          </>
        }
      >
        <label className="block text-sm">
          Name
          <Input className="mt-1" value={saveAs ?? ''} maxLength={60} onChange={(e) => setSaveAs(e.target.value)} autoFocus />
        </label>
        {saveAs && names.includes(saveAs.trim()) && <p className="mt-1 text-xs text-danger">A layout with that name exists.</p>}
      </Dialog>
    </div>
  );
}

function WidgetCard({ def, w, editing, first, last, dragging, onDragStart, onDrop, onDragEnd, onMove, onResize, onHide }: {
  def: WidgetDef; w: DashboardWidget; editing: boolean; first: boolean; last: boolean; dragging: boolean;
  onDragStart: () => void; onDrop: () => void; onDragEnd: () => void;
  onMove: (d: number) => void; onResize: (dim: 'width' | 'height', d: number) => void; onHide: () => void;
}) {
  const navigate = useUi((s) => s.navigate);
  const source: SourceKind = typeof def.source === 'function' ? def.source() : def.source;
  const Body = def.Body;
  const span = { 1: 'md:col-span-1', 2: 'md:col-span-2', 3: 'md:col-span-2 xl:col-span-3' }[w.width as 1 | 2 | 3];
  return (
    <section
      aria-label={def.title}
      draggable={editing}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }}
      onDragOver={(e) => editing && e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); onDrop(); }}
      onDragEnd={onDragEnd}
      className={cn('flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-card', span, editing && 'cursor-move border-dashed border-accent/60', dragging && 'opacity-40')}
      style={{ gridRow: `span ${w.height}` }}
    >
      <header className="flex items-center justify-between gap-2 px-4 pt-3">
        <button className="truncate text-left font-display text-sm font-semibold hover:text-accent" onClick={() => navigate(def.section)} disabled={editing}>
          {def.title}
        </button>
        <SourceBadge source={source} />
      </header>
      {editing ? (
        <div className="flex flex-1 flex-wrap content-center items-center justify-center gap-1 p-3">
          <IconButton label="Move earlier" icon={ArrowUp} disabled={first} onClick={() => onMove(-1)} />
          <IconButton label="Move later" icon={ArrowDown} disabled={last} onClick={() => onMove(1)} />
          <IconButton label="Narrower" icon={Minimize2} disabled={w.width <= 1} onClick={() => onResize('width', -1)} />
          <IconButton label="Wider" icon={MoveHorizontal} disabled={w.width >= 3} onClick={() => onResize('width', 1)} />
          <IconButton label="Shorter" icon={Minimize2} className="rotate-90" disabled={w.height <= 1} onClick={() => onResize('height', -1)} />
          <IconButton label="Taller" icon={MoveVertical} disabled={w.height >= 3} onClick={() => onResize('height', 1)} />
          <IconButton label="Hide" icon={EyeOff} onClick={onHide} />
          <Badge className="w-full justify-center">{w.width} × {w.height}<Maximize2 /></Badge>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-2">
          <Body />
        </div>
      )}
    </section>
  );
}
