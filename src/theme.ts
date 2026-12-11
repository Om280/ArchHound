import { useSyncExternalStore } from 'react';

// Light is the default. The choice is saved per browser; storage can be unavailable (private windows).
export type Theme = 'light' | 'dark';
const KEY = 'archhound-theme';

const read = (): Theme => {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

let cur: Theme = (document.documentElement.dataset.theme as Theme) || read();
const subs = new Set<() => void>();

export function setTheme(t: Theme) {
  cur = t;
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage unavailable: theme still applies for this visit */
  }
  subs.forEach((f) => f());
}

export const useTheme = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => cur,
  );

/** Resolve a CSS custom property (e.g. '--c-archhound', '--ink-100') to a concrete colour string for canvas/WebGL. */
export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
