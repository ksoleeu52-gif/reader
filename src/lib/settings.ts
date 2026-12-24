import { useSyncExternalStore } from 'react';
import { kvGet, kvSet } from './db.ts';
import { DEFAULT_SETTINGS, type Settings } from './types.ts';

let current: Settings = DEFAULT_SETTINGS;
const listeners = new Set<() => void>();
const dark = matchMedia('(prefers-color-scheme: dark)');
const PAPER = { light: '#fcfcfa', dark: '#000000', sepia: '#f3e8d3' };

export const activeTheme = () => (current.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : current.theme);

function applyTheme() {
  const t = activeTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', PAPER[t]);
  try {
    localStorage.setItem('reader-theme', current.theme); // read before first paint in index.html
  } catch {
    /* private mode */
  }
}

export async function loadSettings() {
  current = { ...DEFAULT_SETTINGS, ...(await kvGet<Partial<Settings>>('settings')) };
  applyTheme();
  dark.addEventListener('change', applyTheme);
}
export const getSettings = () => current;
export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  applyTheme();
  listeners.forEach((l) => l());
  kvSet('settings', current);
}
export const useSettings = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );
