/**
 * The only place that talks to the Rust backend. Inside the desktop app it
 * uses Tauri IPC; in a plain browser (vite dev / e2e tests) it falls back to
 * the in-memory preview backend in ./mock.ts, and the UI says so.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen as tauriListen, type UnlistenFn } from '@tauri-apps/api/event';

export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export class AppError extends Error {
  kind: string;
  constructor(kind: string, message: string) {
    super(message);
    this.kind = kind;
    this.name = 'AppError';
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e && typeof e === 'object' && 'message' in e) {
    const o = e as { kind?: unknown; message?: unknown };
    return new AppError(typeof o.kind === 'string' ? o.kind : 'unknown', String(o.message));
  }
  return new AppError('unknown', typeof e === 'string' ? e : 'Something went wrong.');
}

/** Recovery hint shown under error messages. */
export function recoveryHint(e: AppError): string {
  switch (e.kind) {
    case 'validation': return 'Check the highlighted values and try again.';
    case 'not_found': return 'It may have been deleted. Refresh the page.';
    case 'db': return 'Try again. If it keeps happening, restore a backup from Settings > Data and export the logs from Diagnostics.';
    case 'io': return 'Check that the file or folder exists and is not open in another program.';
    case 'unavailable': return 'This feature has no permitted data source yet. Use manual entry or demo mode.';
    case 'window': return 'The overlay window could not be created. Try again or restart the app.';
    default: return 'Try again. Diagnostics (Settings) lists recent errors.';
  }
}

type MockModule = typeof import('./mock');
let mock: Promise<MockModule> | null = null;
const loadMock = () => (mock ??= import('./mock'));

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    if (isTauri()) return await invoke<T>(cmd, args);
    return (await (await loadMock()).mockInvoke(cmd, args ?? {})) as T;
  } catch (e) {
    throw toAppError(e);
  }
}

export async function listen<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (isTauri()) return tauriListen<T>(event, (e) => cb(e.payload));
  return (await loadMock()).mockListen(event, cb as (p: unknown) => void);
}
