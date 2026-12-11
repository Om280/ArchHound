import { summarize, type Summary, type TrialRow } from '../sim/batch';
import type { ControllerId, RunResult, ScenarioConfig } from '../sim/types';
import type { Req, Res } from './protocol';

// A small pool of simulation workers. Jobs go to the least-busy worker.
type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };
type Job = Req extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

const size = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
const workers: { w: Worker; busy: number }[] = [];
const pending = new Map<number, Pending>();
let nextId = 1;

function pool() {
  if (!workers.length)
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
      const slot = { w, busy: 0 };
      w.onmessage = (e: MessageEvent<Res>) => {
        slot.busy--;
        const p = pending.get(e.data.id);
        pending.delete(e.data.id);
        if (!p) return;
        if (e.data.ok) p.resolve(e.data.data);
        else p.reject(new Error(e.data.error));
      };
      workers.push(slot);
    }
  return workers;
}

function send<T>(job: Job): Promise<T> {
  const slot = pool().reduce((a, b) => (b.busy < a.busy ? b : a));
  const id = nextId++;
  slot.busy++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    slot.w.postMessage({ ...job, id } as Req);
  });
}

/** structuredClone-safe copy (zustand state may carry proxies/functions) */
const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export const runOne = (cfg: ScenarioConfig, controller: ControllerId, timerInterval = 3) =>
  send<RunResult>({ type: 'run', cfg: plain(cfg), controller, timerInterval });

export const tune = (cfg: ScenarioConfig) => send<{ interval: number; scores: { interval: number; ttc: number }[] }>({ type: 'tune', cfg: plain(cfg) });

export interface BatchResult {
  rows: TrialRow[];
  summary: Summary[];
  timerInterval: number;
  trials: number;
  config: ScenarioConfig;
}

/** Monte Carlo over `trials` seeded trials, split into chunks across the pool. */
export async function runBatch(
  cfg: ScenarioConfig,
  controllers: ControllerId[],
  trials = 200,
  onProgress?: (done: number, total: number) => void,
): Promise<BatchResult> {
  const { interval } = controllers.includes('timer') ? await tune(cfg) : { interval: 3 };
  // ~3 jobs per worker keeps every core busy to the end without much messaging overhead
  const chunk = Math.max(1, Math.min(10, Math.ceil(trials / (size * 3))));
  let done = 0;
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(trials / chunk) }, (_, i) =>
      send<TrialRow[]>({ type: 'trials', cfg: plain(cfg), controllers, from: i * chunk, to: Math.min(trials, (i + 1) * chunk), timerInterval: interval }).then(
        (r) => {
          done += r.length / controllers.length;
          onProgress?.(done, trials);
          return r;
        },
      ),
    ),
  );
  const rows = parts.flat();
  return { rows, summary: summarize(rows, controllers), timerInterval: interval, trials, config: cfg };
}
