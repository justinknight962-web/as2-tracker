/** Native open/save dialogs. In the browser preview these are unavailable. */
import { isTauri } from './ipc';

export interface FileFilter { name: string; extensions: string[] }

export async function pickOpen(title: string, filters: FileFilter[]): Promise<string | null> {
  if (!isTauri()) throw new Error('Files can only be opened in the desktop app.');
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ title, filters, multiple: false, directory: false });
  return typeof r === 'string' ? r : null;
}

export async function pickSave(title: string, defaultPath: string, filters: FileFilter[]): Promise<string | null> {
  if (!isTauri()) throw new Error('Files can only be saved in the desktop app.');
  const { save } = await import('@tauri-apps/plugin-dialog');
  return (await save({ title, defaultPath, filters })) ?? null;
}

export async function assetUrl(path: string): Promise<string> {
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  return convertFileSrc(path);
}
