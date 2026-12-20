import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, ChevronsLeft, ChevronsRight, Command, FlaskConical, Search, Trash2, X } from 'lucide-react';
import { NAV } from '@/navigation';
import { sections, DISCLAIMER } from '@/localisation/en';
import { useUi, reportError, type SectionId } from '@/stores/ui';
import { useCombat } from '@/stores/combat';
import { useActiveCharacter, useCharacters, useNow, useResetState, useSettings, usePatchSettings, keys } from '@/hooks/data';
import { api } from '@/services/api';
import { isTauri } from '@/services/ipc';
import { clock, countdown, dateTime, zoneName } from '@/utils/format';
import { Badge, Button, IconButton, Kbd, Select, Spinner, Tip } from '@/components/ui';
import { cn } from '@/utils/cn';
import { ErrorBoundary } from '@/components/ErrorBoundary';

export function AppShell() {
  const section = useUi((s) => s.section);
  const item = NAV.find((n) => n.id === section) ?? NAV[0];
  const Page = item.page;
  const setPalette = useUi((s) => s.setPalette);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(!useUi.getState().paletteOpen);
      }
    };
    const onHash = () => useUi.getState().syncFromHash();
    window.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onHash);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onHash);
      window.removeEventListener('hashchange', onHash);
    };
  }, [setPalette]);

  useEffect(() => {
    document.title = `${sections[section].label} · AS2 Tracker`;
  }, [section]);

  return (
    <div className="flex h-full flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-on-accent">
        Skip to content
      </a>
      {!isTauri() && <PreviewBanner />}
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto px-6 py-5 outline-none">
            <ErrorBoundary key={section} area={sections[section].label}>
              <Suspense fallback={<Spinner label={`Loading ${sections[section].label}`} />}>
                <Page />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>
      <NotificationCenter />
      <CommandPalette />
    </div>
  );
}

function PreviewBanner() {
  return (
    <div role="note" className="flex items-center justify-center gap-2 border-b border-warning/40 bg-warning/10 px-4 py-1.5 text-xs text-fg">
      <FlaskConical className="size-3.5 text-warning" aria-hidden />
      Browser preview: data is kept in this browser only, and files, overlays, global shortcuts and desktop notifications need the desktop app.
    </div>
  );
}

function Sidebar() {
  const { section, navigate, sidebarCollapsed: collapsed, toggleSidebar } = useUi();
  const groups = useMemo(() => [...new Set(NAV.map((n) => n.group))], []);
  return (
    <nav aria-label="Main" className={cn('flex shrink-0 flex-col border-r border-line bg-panel transition-[width]', collapsed ? 'w-[60px]' : 'w-[232px]')}>
      <div className="flex h-14 items-center gap-2 border-b border-line px-3">
        <img src="/icon.png" alt="" className="size-8 shrink-0" />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="font-display text-sm font-bold tracking-wider text-accent">AS2 TRACKER</div>
            <div className="text-[10px] text-muted">Unofficial companion</div>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-2">
        {groups.map((g) => (
          <div key={g} className="mb-2">
            {!collapsed && <div className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-muted">{g}</div>}
            <ul>
              {NAV.filter((n) => n.group === g).map((n) => {
                const Icon = n.icon;
                const active = n.id === section;
                const btn = (
                  <button
                    onClick={() => navigate(n.id)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'mx-2 flex w-[calc(100%-1rem)] items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors',
                      active ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-hover hover:text-fg',
                      collapsed && 'justify-center px-0',
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden />
                    {collapsed ? <span className="sr-only">{sections[n.id].label}</span> : <span className="truncate">{sections[n.id].label}</span>}
                  </button>
                );
                return <li key={n.id}>{collapsed ? <Tip label={sections[n.id].label}>{btn}</Tip> : btn}</li>;
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line p-2">
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight /> : <><ChevronsLeft /> Collapse</>}
        </Button>
        {!collapsed && <p className="px-2 pt-1 text-[10px] leading-snug text-muted">{DISCLAIMER}</p>}
      </div>
    </nav>
  );
}

function CharacterSwitcher() {
  const { data: chars } = useCharacters();
  const { id, setActive } = useActiveCharacter();
  const navigate = useUi((s) => s.navigate);
  if (chars.length === 0) {
    return (
      <Button size="sm" variant="outline" onClick={() => navigate('characters')}>
        Add a character
      </Button>
    );
  }
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      <span className="sr-only sm:not-sr-only">Character</span>
      <Select aria-label="Active character" className="h-8 w-44" value={id ?? ''} onChange={(e) => setActive(e.target.value ? Number(e.target.value) : null)}>
        {id == null && <option value="">Choose…</option>}
        {chars.map((c) => (
          <option key={c.id} value={c.id!}>
            {c.name}
            {c.server ? ` · ${c.server}` : ''}
          </option>
        ))}
      </Select>
    </label>
  );
}

function TopBar() {
  const now = useNow(1000);
  const { data: settings } = useSettings();
  const { data: reset } = useResetState();
  const snapshot = useCombat((s) => s.snapshot);
  const { data: notes } = useQuery({ queryKey: keys.notifications, queryFn: () => api.notifications(200), refetchInterval: 60_000 });
  const unread = (notes ?? []).filter((n) => !n.read).length;
  const { setNotificationsOpen, setPalette, navigate } = useUi();
  const serverTz = settings?.serverTimeZone ?? 'UTC';
  const dnd = settings?.notifications.doNotDisturb;
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-panel/60 px-4">
      <CharacterSwitcher />
      <div className="hidden items-center gap-4 text-xs md:flex" aria-label="Clocks">
        <div>
          <div className="text-muted">Local</div>
          <div className="tabular font-medium text-fg">{clock(now, undefined, true)}</div>
        </div>
        <div>
          <div className="text-muted">Server ({zoneName(serverTz, new Date(now))})</div>
          <div className="tabular font-medium text-fg">{clock(now, serverTz, true)}</div>
        </div>
      </div>
      {reset && (
        <div className="hidden items-center gap-4 text-xs lg:flex">
          <Tip label={`Daily reset at ${dateTime(reset.dailyNext)}${reset.confirmed ? '' : '. Schedule not confirmed: check it in Settings > Resets.'}`}>
            <button className="text-left" onClick={() => navigate('tasks')}>
              <div className="text-muted">Daily reset {!reset.confirmed && <span className="text-warning">(unconfirmed)</span>}</div>
              <div className="tabular font-medium text-fg">{countdown(reset.dailyNext, now)}</div>
            </button>
          </Tip>
          <Tip label={`Weekly reset at ${dateTime(reset.weeklyNext)}`}>
            <button className="text-left" onClick={() => navigate('tasks')}>
              <div className="text-muted">Weekly reset</div>
              <div className="tabular font-medium text-fg">{countdown(reset.weeklyNext, now)}</div>
            </button>
          </Tip>
        </div>
      )}
      <div className="ml-auto flex items-center gap-2">
        {snapshot?.demoRunning && (
          <button onClick={() => navigate('dps')}>
            <Badge tone="warning">
              <FlaskConical /> Demo combat running
            </Badge>
          </button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setPalette(true)} aria-label="Open command palette (Ctrl+K)">
          <Search /> <span className="hidden xl:inline">Search</span> <Kbd>Ctrl K</Kbd>
        </Button>
        <Tip label={dnd ? 'Notifications (do not disturb is on)' : 'Notifications'}>
          <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications, ${unread} unread`} onClick={() => setNotificationsOpen(true)}>
            {dnd ? <BellOff /> : <Bell />}
            {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">{unread > 99 ? '99+' : unread}</span>}
          </Button>
        </Tip>
      </div>
    </header>
  );
}

function NotificationCenter() {
  const open = useUi((s) => s.notificationsOpen);
  const setOpen = useUi((s) => s.setNotificationsOpen);
  const qc = useQueryClient();
  const { data: notes } = useQuery({ queryKey: keys.notifications, queryFn: () => api.notifications(200), enabled: open });
  const { data: settings } = useSettings();
  const { patch } = usePatchSettings();
  const refresh = () => void qc.invalidateQueries({ queryKey: keys.notifications });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/30" onClick={() => setOpen(false)} aria-hidden />
      <aside role="dialog" aria-label="Notification centre" className="fixed bottom-0 right-0 top-0 z-40 flex w-[380px] max-w-full flex-col border-l border-line bg-panel shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-display font-semibold">Notifications</h2>
          <IconButton label="Close" icon={X} onClick={() => setOpen(false)} />
        </div>
        <div className="flex flex-wrap gap-2 border-b border-line px-4 py-2">
          <Button size="sm" onClick={() => api.markRead().then(refresh).catch((e) => reportError(e))}>Mark all read</Button>
          <Button size="sm" onClick={() => api.clearNotifications().then(refresh).catch((e) => reportError(e))}>
            <Trash2 /> Clear
          </Button>
          {settings && (
            <Button size="sm" variant={settings.notifications.doNotDisturb ? 'primary' : 'secondary'} aria-pressed={settings.notifications.doNotDisturb} onClick={() => patch((s) => ({ ...s, notifications: { ...s.notifications, doNotDisturb: !s.notifications.doNotDisturb } }))}>
              <BellOff /> Do not disturb
            </Button>
          )}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {(notes ?? []).length === 0 && <li className="p-6 text-center text-sm text-muted">No notifications.</li>}
          {(notes ?? []).map((n) => (
            <li key={n.id} className={cn('border-b border-line/60 px-4 py-3', !n.read && 'bg-accent/5')}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-fg">{n.title}</p>
                {!n.read && (
                  <button className="text-xs text-accent hover:underline" onClick={() => api.markRead(n.id).then(refresh).catch((e) => reportError(e))}>
                    Mark read
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted">{n.body}</p>
              <p className="mt-1 text-[11px] text-muted">{dateTime(n.createdAt)} · {n.category}</p>
            </li>
          ))}
        </ul>
      </aside>
    </>
  );
}

interface PaletteAction { id: string; label: string; hint: string; run: () => void | Promise<unknown> }

function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPalette);
  const navigate = useUi((s) => s.navigate);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const actions: PaletteAction[] = useMemo(() => {
    const go = NAV.map((n) => ({ id: `go-${n.id}`, label: sections[n.id].label, hint: 'Go to', run: () => navigate(n.id as SectionId) }));
    const run = (f: () => Promise<unknown>, done: string) => () => f().then(() => useUi.getState().toast({ tone: 'success', title: done })).catch((e) => reportError(e));
    return [
      ...go,
      { id: 'demo-start', label: 'Start demo combat', hint: 'Combat', run: run(() => api.combatDemo(true), 'Demo combat started') },
      { id: 'demo-stop', label: 'Stop demo combat', hint: 'Combat', run: run(() => api.combatDemo(false), 'Demo combat stopped') },
      { id: 'save-fight', label: 'Save and reset current fight', hint: 'Combat', run: run(() => api.combatReset(true), 'Fight saved') },
      { id: 'ov-dps', label: 'Toggle DPS overlay', hint: 'Overlay', run: run(() => api.overlayToggle('dps'), 'DPS overlay toggled') },
      { id: 'ov-edit-on', label: 'Overlay edit mode on', hint: 'Overlay', run: run(() => api.overlaySetEdit(true), 'Overlay edit mode on') },
      { id: 'ov-edit-off', label: 'Overlay edit mode off', hint: 'Overlay', run: run(() => api.overlaySetEdit(false), 'Overlay edit mode off') },
      { id: 'ov-hide', label: 'Hide or restore all overlays', hint: 'Overlay', run: run(() => api.overlayHideAll(), 'Overlays toggled') },
      { id: 'backup', label: 'Back up the database now', hint: 'Data', run: run(() => api.backupNow(), 'Backup created') },
    ];
  }, [navigate]);
  const list = actions.filter((a) => (a.label + ' ' + a.hint).toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
    }
  }, [open]);
  if (!open) return null;
  const choose = (a?: PaletteAction) => {
    if (!a) return;
    setOpen(false);
    void a.run();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[12vh]" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label="Command palette" className="w-[560px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-line bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Command className="size-4 text-muted" aria-hidden />
          <input
            autoFocus
            aria-label="Search sections and actions"
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={list[idx] ? `pal-${list[idx].id}` : undefined}
            className="h-11 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted"
            placeholder="Go to a section or run an action…"
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(list.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
              else if (e.key === 'Enter') choose(list[idx]);
            }}
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
          {list.length === 0 && <li className="px-4 py-3 text-sm text-muted">Nothing matches.</li>}
          {list.map((a, i) => (
            <li key={a.id} id={`pal-${a.id}`} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => choose(a)} className={cn('flex cursor-pointer items-center justify-between px-4 py-2 text-sm', i === idx ? 'bg-accent/15 text-fg' : 'text-muted')}>
              <span>{a.label}</span>
              <span className="text-xs">{a.hint}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function Section({ children }: { children: ReactNode }) {
  return <section className="space-y-4">{children}</section>;
}
