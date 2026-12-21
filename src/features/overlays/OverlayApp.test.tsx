import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { mockReset } from '@/services/mock';
import { api } from '@/services/api';
import { renderWithProviders, seedCharacter } from '@/tests/render';
import type { OverlayState } from '@/bindings/OverlayState';
import type { OverlayWidget } from '@/bindings/OverlayWidget';
import OverlayApp from './OverlayApp';

// Pretend to be inside the desktop app for this component only; the backend
// calls still go to the preview backend.
vi.mock('@/services/ipc', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/services/ipc')>()), isTauri: () => true }));
const fakeWindow = { startDragging: vi.fn(async () => {}), startResizeDragging: vi.fn(async () => {}) };
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => fakeWindow }));

const widget = (over: Partial<OverlayWidget> = {}): OverlayWidget => ({ kind: 'daily', visible: true, x: null, y: null, width: 280, height: 200, opacity: 0.85, clickThrough: false, locked: false, fontScale: 1, compact: false, accent: null, ...over });
const useState = (w: OverlayWidget, editMode = false) =>
  vi.spyOn(api, 'overlayState').mockResolvedValue({ profile: 'pve', editMode, widgets: [w], open: [w.kind] } as OverlayState);

beforeEach(async () => {
  mockReset();
  vi.restoreAllMocks();
  fakeWindow.startDragging.mockClear();
  fakeWindow.startResizeDragging.mockClear();
  await seedCharacter('Aria');
});

describe('Overlay window', () => {
  it('drags from anywhere without edit mode', async () => {
    useState(widget());
    renderWithProviders(<OverlayApp kind="daily" />);
    fireEvent.mouseDown(await screen.findByText('Daily tasks'));
    await waitFor(() => expect(fakeWindow.startDragging).toHaveBeenCalledTimes(1));
    fireEvent.mouseDown(await screen.findByText('Nightmare'));
    await waitFor(() => expect(fakeWindow.startDragging).toHaveBeenCalledTimes(2));
  });

  it('resizes from the corner grip without also dragging', async () => {
    useState(widget());
    renderWithProviders(<OverlayApp kind="daily" />);
    fireEvent.mouseDown(await screen.findByRole('button', { name: 'Resize overlay' }));
    await waitFor(() => expect(fakeWindow.startResizeDragging).toHaveBeenCalledWith('SouthEast'));
    expect(fakeWindow.startDragging).not.toHaveBeenCalled();
  });

  it('ignores right clicks', async () => {
    useState(widget());
    renderWithProviders(<OverlayApp kind="daily" />);
    fireEvent.mouseDown(await screen.findByText('Daily tasks'), { button: 2 });
    await new Promise((r) => setTimeout(r, 20));
    expect(fakeWindow.startDragging).not.toHaveBeenCalled();
  });

  it('does not move or resize a locked overlay, even in edit mode', async () => {
    useState(widget({ locked: true }), true);
    renderWithProviders(<OverlayApp kind="daily" />);
    fireEvent.mouseDown(await screen.findByText('Daily tasks'));
    await new Promise((r) => setTimeout(r, 20));
    expect(fakeWindow.startDragging).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Resize overlay' })).not.toBeInTheDocument();
    expect(screen.getByText('Locked (unlock in Overlay Manager)')).toBeInTheDocument();
  });

  it('does not start a drag from the close button in edit mode', async () => {
    useState(widget(), true);
    renderWithProviders(<OverlayApp kind="daily" />);
    fireEvent.mouseDown(await screen.findByRole('button', { name: 'Hide this overlay' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(fakeWindow.startDragging).not.toHaveBeenCalled();
  });
});
