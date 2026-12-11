export const fmt = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
export const pct = (v: number, d = 0) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : '—');
/** Batches saved before Realistic mode existed have no flag: they are idealised. */
export const modeLabel = (realism?: boolean) => (realism ? 'Realistic' : 'Idealised');
export const caption = (n: number, realism?: boolean) => `Reduced-order model · ${modeLabel(realism)} · seeded · ${n} trials`;
export const REALISTIC_NOTE = 'Realistic mode adds non-ideal plant effects; its numbers are not comparable with idealised results.';
