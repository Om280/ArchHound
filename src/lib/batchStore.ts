import type { BatchResult } from '../worker/client';

const KEY = 'archhound.batch.v1';
export interface Saved {
  presetId: string;
  /** true = Realistic mode; saved batches from before the mode existed count as idealised */
  realism: boolean;
  batch: BatchResult;
}

export function saveBatch(presetId: string, batch: BatchResult) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ presetId, realism: !!batch.config?.realism, batch }));
  } catch {
    /* storage full or blocked: the in-memory store still works */
  }
}

// JSON turns NaN into null; restore it so formatting and summaries stay correct.
export function loadBatch(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (!s?.batch?.summary) return null;
    s.realism = !!(s.realism ?? s.batch.config?.realism);
    if (s.batch.config) s.batch.config.realism = s.realism;
    for (const r of s.batch.rows) r.locError ??= NaN;
    for (const m of s.batch.summary) {
      m.locErrorMean ??= NaN;
      m.locErrorMedian ??= NaN;
    }
    return s;
  } catch {
    return null;
  }
}
