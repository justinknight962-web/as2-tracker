/**
 * Map with the user's own markers. No game map imagery is bundled: the
 * user imports an image they are allowed to use, or uses the demo grid.
 * Live player position stays off because no permitted source exists.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { Check, Crosshair, ImagePlus, Maximize, MapPin, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { PageHeader, Button, Card, CardTitle, Badge, Checkbox, Field, Input, NumberInput, Select, Textarea, EmptyState, IconButton, Notice, SourceBadge } from '@/components/ui';
import { Dialog } from '@/components/ui/dialog';
import { useList, useRemove, useSave } from '@/hooks/data';
import { api } from '@/services/api';
import { isTauri } from '@/services/ipc';
import { assetUrl, pickOpen } from '@/services/files';
import { confirmAction, reportError, toast, useUi } from '@/stores/ui';
import { sections } from '@/localisation/en';
import { dateTime } from '@/utils/format';
import { useChartTheme } from '@/components/charts';
import type { MapMarker } from '@/bindings/MapMarker';
import type { MapRegion } from '@/bindings/MapRegion';
import type { Draft } from '@/services/entities';
import { cn } from '@/utils/cn';

export const MARKER_CATEGORIES = ['quest', 'npc', 'gathering', 'boss', 'collection', 'pet', 'portal', 'dungeon', 'vendor', 'note'];

function gridSvg(w: number, h: number, line: string, bg: string) {
  const step = 50;
  let lines = '';
  for (let x = 0; x <= w; x += step) lines += `<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="${line}" stroke-opacity="${x % 250 === 0 ? 0.45 : 0.18}" stroke-width="${x % 250 === 0 ? 2 : 1}"/>`;
  for (let y = 0; y <= h; y += step) lines += `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="${line}" stroke-opacity="${y % 250 === 0 ? 0.45 : 0.18}" stroke-width="${y % 250 === 0 ? 2 : 1}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${bg}"/>${lines}<text x="${w / 2}" y="${h / 2}" fill="${line}" font-size="28" font-family="sans-serif" text-anchor="middle" opacity="0.6">Demo grid: not a game map</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export default function MapPage() {
  const { data: regions } = useList('mapRegions');
  const detail = useUi((s) => s.detail);
  const focusId = detail?.startsWith('marker:') ? Number(detail.slice(7)) : null;
  const { data: allMarkers } = useList('mapMarkers');
  const [regionId, setRegionId] = useState<number | null>(null);
  const region = regions?.find((r) => r.id === regionId) ?? regions?.[0] ?? null;
  useEffect(() => {
    if (focusId == null) return;
    const m = allMarkers?.find((x) => x.id === focusId);
    if (m) setRegionId(m.regionId);
  }, [focusId, allMarkers]);
  const saveRegion = useSave('mapRegions');
  const removeRegion = useRemove('mapRegions');

  async function importImage() {
    try {
      const path = await pickOpen('Import a map image', [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]);
      if (!path) return;
      const file = await api.mapImportImage(path);
      const url = await assetUrl(await api.mapImagePath(file));
      const img = new Image();
      await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('The image could not be loaded.')); img.src = url; });
      const name = path.split(/[\\/]/).pop()!.replace(/\.[a-z]+$/i, '').slice(0, 80) || 'Map';
      const r = await saveRegion.mutateAsync({ name, imageFile: file, width: img.naturalWidth, height: img.naturalHeight, gameXMin: null, gameXMax: null, gameYMin: null, gameYMax: null, notes: 'Imported by you. Make sure you have the right to use this image.', source: 'manual' });
      setRegionId(r.id!);
      toast({ tone: 'success', title: 'Map imported' });
    } catch (e) {
      reportError(e, 'Import failed');
    }
  }

  return (
    <div>
      <PageHeader
        title={sections.map.label}
        description="Place your own markers on your own map images. No game maps or coordinates are bundled."
        actions={
          <>
            <Select aria-label="Map" className="h-9 w-52" value={region?.id ?? ''} onChange={(e) => setRegionId(Number(e.target.value))}>
              {(regions ?? []).map((r) => <option key={r.id} value={r.id!}>{r.name}</option>)}
            </Select>
            <Button onClick={importImage} disabled={!isTauri()} title={isTauri() ? undefined : 'Needs the desktop app'}><ImagePlus /> Import image</Button>
            {region && region.source !== 'demo' && (
              <IconButton label="Delete this map" icon={Trash2} onClick={async () => {
                if (await confirmAction({ title: `Delete map “${region.name}”?`, body: 'All markers on it are deleted too. The image file stays in the maps folder.', danger: true, confirmLabel: 'Delete' })) { removeRegion.mutate(region.id!); setRegionId(null); }
              }} />
            )}
          </>
        }
      />
      <Notice className="mb-3" title="Live player position is off">
        No permitted source for your in-game position exists, so the map never tracks you. Use only images you have the right to use (for example your own screenshots).
      </Notice>
      {region ? <MapView region={region} focusId={focusId} /> : <EmptyState icon={MapPin} title="No maps" body="Import an image to start." />}
    </div>
  );
}

function MapView({ region, focusId }: { region: MapRegion; focusId: number | null }) {
  const { data: markers } = useList('mapMarkers', { parentId: region.id! });
  const { data: quests } = useList('quests');
  const save = useSave('mapMarkers');
  const remove = useRemove('mapMarkers');
  const theme = useChartTheme();
  const box = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const [ready, setReady] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Draft<MapMarker> | null>(null);
  const [selected, setSelected] = useState<number | null>(focusId);
  const [cats, setCats] = useState<Set<string>>(new Set(MARKER_CATEGORIES));
  const [showDone, setShowDone] = useState(true);
  const [q, setQ] = useState('');
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const addingRef = useRef(adding);
  addingRef.current = adding;

  const colour = (cat: string) => theme.colors[Math.max(0, MARKER_CATEGORIES.indexOf(cat)) % theme.colors.length];
  const visible = useMemo(() => (markers ?? []).filter((m) => (cats.has(m.category) || !MARKER_CATEGORIES.includes(m.category)) && (showDone || !m.completed) && (!q.trim() || m.name.toLowerCase().includes(q.trim().toLowerCase()))), [markers, cats, showDone, q]);

  // Resolve the background image.
  useEffect(() => {
    let live = true;
    if (!region.imageFile) setImgUrl(gridSvg(region.width, region.height, theme.muted, theme.surface));
    else api.mapImagePath(region.imageFile).then(assetUrl).then((u) => live && setImgUrl(u)).catch((e) => reportError(e, 'Map image missing'));
    return () => { live = false; };
  }, [region.imageFile, region.width, region.height, theme.muted, theme.surface]);

  // Create the Leaflet map once per region.
  useEffect(() => {
    if (!box.current || !imgUrl) return;
    let disposed = false;
    (async () => {
      const L = (await import('leaflet')).default;
      (window as unknown as { L: typeof L }).L = L;
      await import('leaflet.markercluster');
      if (disposed || !box.current) return;
      LRef.current = L;
      const bounds: Leaflet.LatLngBoundsExpression = [[0, 0], [region.height, region.width]];
      const map = L.map(box.current, { crs: L.CRS.Simple, minZoom: -4, maxZoom: 3, zoomSnap: 0.25, attributionControl: false, zoomControl: false });
      L.control.zoom({ position: 'bottomright' }).addTo(map);
      L.imageOverlay(imgUrl, bounds).addTo(map);
      map.fitBounds(bounds);
      map.setMaxBounds(L.latLngBounds([[-region.height * 0.25, -region.width * 0.25], [region.height * 1.25, region.width * 1.25]]));
      map.on('click', (e: Leaflet.LeafletMouseEvent) => {
        if (!addingRef.current) return;
        const x = Math.round(Math.min(region.width, Math.max(0, e.latlng.lng)));
        const y = Math.round(Math.min(region.height, Math.max(0, region.height - e.latlng.lat)));
        setAdding(false);
        setEditing({ regionId: region.id!, name: '', category: 'note', x, y, description: '', favourite: false, completed: false, questId: null, lastVerified: null, sourceRef: '', source: 'manual' });
      });
      const group = (L as unknown as { markerClusterGroup: (o: object) => Leaflet.LayerGroup }).markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 45,
        iconCreateFunction: (c: { getChildCount: () => number }) => L.divIcon({ html: `<div class="nx-cluster">${c.getChildCount()}</div>`, className: '', iconSize: [34, 34] }),
      });
      group.addTo(map);
      mapRef.current = map;
      layerRef.current = group;
      setReady(true);
    })().catch((e) => reportError(e, 'The map could not start'));
    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      setReady(false);
    };
  }, [imgUrl, region.id, region.width, region.height]);

  // Redraw markers.
  useEffect(() => {
    const L = LRef.current, group = layerRef.current;
    if (!ready || !L || !group) return;
    group.clearLayers();
    for (const m of visible) {
      const icon = L.divIcon({ html: `<div class="nx-marker${m.completed ? ' done' : ''}" style="background:${colour(m.category)}"></div>`, className: '', iconSize: [18, 18], iconAnchor: [9, 9] });
      const mk = L.marker([region.height - m.y, m.x], { icon, title: m.name, keyboard: true, alt: m.name });
      mk.on('click', () => setSelected(m.id!));
      group.addLayer(mk);
    }
  }, [ready, visible, region.height]);

  // Fly to a marker chosen elsewhere (quests, route, list).
  useEffect(() => {
    const m = (markers ?? []).find((x) => x.id === selected);
    if (ready && m && mapRef.current) mapRef.current.setView([region.height - m.y, m.x], Math.max(mapRef.current.getZoom(), 0.5));
  }, [selected, ready, markers, region.height]);

  const sel = (markers ?? []).find((m) => m.id === selected) ?? null;
  const done = (markers ?? []).filter((m) => m.completed).length;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div ref={wrap} className={cn('relative overflow-hidden rounded-lg border border-line bg-panel', adding && 'nx-adding')}>
        <div className="absolute left-2 top-2 z-[500] flex gap-1">
          <Button size="sm" variant={adding ? 'primary' : 'secondary'} aria-pressed={adding} onClick={() => setAdding((v) => !v)}>{adding ? <X /> : <Plus />} {adding ? 'Click the map…' : 'Add marker'}</Button>
          <Button size="sm" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())}><Maximize /> Fullscreen</Button>
          <Button size="sm" disabled title="Live position is unavailable: no permitted data source."><Crosshair /> My position: off</Button>
        </div>
        {/* Leaflet owns this element's classes: never change className here. */}
        <div ref={box} className="h-[620px] w-full" role="application" aria-label={`Map ${region.name}. Use the marker list for keyboard access.`} />
      </div>
      <div className="space-y-3">
        <Card>
          <CardTitle action={<SourceBadge source={region.source} />}>{region.name}</CardTitle>
          <p className="text-xs text-muted">{region.width} × {region.height} px · {done}/{markers?.length ?? 0} markers completed</p>
          <Input className="mt-2" aria-label="Search markers" placeholder="Search markers" value={q} onChange={(e) => setQ(e.target.value)} />
          <fieldset className="mt-2">
            <legend className="text-xs text-muted">Layers</legend>
            <div className="mt-1 grid grid-cols-2 gap-1">
              {MARKER_CATEGORIES.map((c) => (
                <label key={c} className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" className="size-3.5" checked={cats.has(c)} onChange={(e) => setCats((s) => { const n = new Set(s); if (e.target.checked) n.add(c); else n.delete(c); return n; })} />
                  <span className="size-2.5 rounded-full" style={{ background: colour(c) }} aria-hidden />{c}
                </label>
              ))}
            </div>
            <Checkbox className="mt-2 text-xs" checked={showDone} onChange={setShowDone} label="Show completed" />
          </fieldset>
        </Card>
        {sel && (
          <Card>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-medium">{sel.favourite && '★ '}{sel.name}</h3>
                <p className="text-xs text-muted">{sel.category} · x {sel.x}, y {sel.y}</p>
              </div>
              <IconButton label="Close" icon={X} onClick={() => setSelected(null)} />
            </div>
            {sel.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{sel.description}</p>}
            {sel.questId != null && <p className="mt-1 text-xs">Quest: {quests?.find((x) => x.id === sel.questId)?.name ?? '–'}</p>}
            <p className="mt-1 text-xs text-muted">Last checked: {sel.lastVerified ? dateTime(sel.lastVerified) : 'never'}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              <Button size="sm" variant={sel.completed ? 'secondary' : 'primary'} onClick={() => save.mutate({ ...sel, completed: !sel.completed })}><Check /> {sel.completed ? 'Mark not done' : 'Mark done'}</Button>
              <Button size="sm" onClick={() => save.mutate({ ...sel, lastVerified: new Date().toISOString() })}>Checked now</Button>
              <IconButton label="Favourite" icon={Star} className={sel.favourite ? 'text-accent' : ''} onClick={() => save.mutate({ ...sel, favourite: !sel.favourite })} />
              <IconButton label="Edit marker" icon={Pencil} onClick={() => setEditing(sel)} />
              <IconButton label="Delete marker" icon={Trash2} onClick={async () => { if (await confirmAction({ title: `Delete “${sel.name}”?`, body: 'Quest objectives linked to it are unlinked.', danger: true, confirmLabel: 'Delete' })) { remove.mutate(sel.id!); setSelected(null); } }} />
            </div>
          </Card>
        )}
        <Card className="max-h-[300px] overflow-y-auto p-2">
          <ul aria-label="Markers">
            {visible.length === 0 && <li className="p-2 text-sm text-muted">No markers shown.</li>}
            {visible.map((m) => (
              <li key={m.id}>
                <button onClick={() => setSelected(m.id!)} aria-pressed={selected === m.id} className={cn('flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-hover', selected === m.id && 'bg-accent/10')}>
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: colour(m.category) }} aria-hidden />
                  <span className={cn('min-w-0 flex-1 truncate', m.completed && 'text-muted line-through')}>{m.name}</span>
                  {m.completed && <Badge tone="success">done</Badge>}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {editing && <MarkerDialog value={editing} region={region} onClose={() => setEditing(null)} onSaved={(id) => setSelected(id)} />}
    </div>
  );
}

function MarkerDialog({ value, region, onClose, onSaved }: { value: Draft<MapMarker>; region: MapRegion; onClose: () => void; onSaved: (id: number) => void }) {
  const [m, setM] = useState(value);
  const save = useSave('mapMarkers');
  const { data: quests } = useList('quests');
  const set = <K extends keyof Draft<MapMarker>>(k: K, v: Draft<MapMarker>[K]) => setM({ ...m, [k]: v });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={m.id ? 'Edit marker' : 'New marker'} footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!m.name.trim()} onClick={async () => { const r = await save.mutateAsync({ ...m, name: m.name.trim() }); onSaved(r.id!); onClose(); }}>Save</Button>
      </>
    }>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={m.name} maxLength={120} onChange={(e) => set('name', e.target.value)} autoFocus />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={m.category} onChange={(e) => set('category', e.target.value)} options={MARKER_CATEGORIES.map((c) => ({ value: c, label: c }))} />}</Field>
        <Field label="Quest">{(id) => <Select id={id} value={m.questId ?? ''} onChange={(e) => set('questId', e.target.value ? Number(e.target.value) : null)}><option value="">None</option>{(quests ?? []).map((q) => <option key={q.id} value={q.id!}>{q.name}</option>)}</Select>}</Field>
        <Field label={`X (0–${region.width})`}>{(id) => <NumberInput id={id} value={m.x} min={0} max={region.width} onChange={(v) => set('x', Math.min(region.width, Math.max(0, v ?? 0)))} />}</Field>
        <Field label={`Y (0–${region.height})`}>{(id) => <NumberInput id={id} value={m.y} min={0} max={region.height} onChange={(v) => set('y', Math.min(region.height, Math.max(0, v ?? 0)))} />}</Field>
        <Field label="Description" className="sm:col-span-2">{(id) => <Textarea id={id} value={m.description} maxLength={2000} onChange={(e) => set('description', e.target.value)} />}</Field>
        <Field label="Where you found it" className="sm:col-span-2" hint="Optional note or link.">{(id) => <Input id={id} value={m.sourceRef} maxLength={300} onChange={(e) => set('sourceRef', e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}
