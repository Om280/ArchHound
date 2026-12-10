import { useSyncExternalStore } from 'react';

// Hash routing keeps the static build working on any host (incl. GitHub Pages subpaths).
// #/sim?preset=clean&seed=42
export type Route = { path: string; params: URLSearchParams };

const read = (): Route => {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path: path || '/', params: new URLSearchParams(qs) };
};

let cur = read();
const subs = new Set<() => void>();
window.addEventListener('hashchange', () => {
  cur = read();
  subs.forEach((f) => f());
});

export const useRoute = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => cur,
  );

export function navigate(path: string, params?: Record<string, string | number>) {
  const qs = params ? new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString() : '';
  location.hash = path + (qs ? `?${qs}` : '');
}

/** update query params without adding history entries */
export function replaceParams(params: Record<string, string | number>) {
  const r = read();
  for (const [k, v] of Object.entries(params)) r.params.set(k, String(v));
  history.replaceState(null, '', `#${r.path}?${r.params.toString()}`);
  cur = read();
  subs.forEach((f) => f());
}
