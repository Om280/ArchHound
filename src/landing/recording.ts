import { presetById } from '../sim/presets';
import type { RunResult, SimEvent } from '../sim/types';
import { runOne } from '../worker/client';

// Real recordings that drive the landing visuals. Nothing on the landing page is scripted:
// every number shown is read from one of these runs.

type Ev<K extends SimEvent['kind']> = Extract<SimEvent, { kind: K }>;

export interface Rec {
  seed: number;
  run: RunResult;
  fires: Ev<'fire'>[];
  estimates: Ev<'estimate'>[];
  waves: Ev<'waves'>[];
  captions: Ev<'caption'>[];
  states: Ev<'state'>[];
  calEnd: number; // first SENSE
  detect: number;
  actuate: number; // first clearing shot
  clears: Ev<'fire'>[];
  recovered: number; // NaN if never
  learnedV: number; // parsed from the controller's own caption
  trueV: number;
  /** largest extra arrival delay (interrogation minus calibration, same cannon), seconds */
  excess: { sensor: number; cannon: number; dt: number };
}

const of = <K extends SimEvent['kind']>(r: RunResult, k: K) => r.events.filter((e): e is Ev<K> => e.kind === k);

function derive(seed: number, run: RunResult): Rec {
  const fires = of(run, 'fire');
  const waves = of(run, 'waves');
  const captions = of(run, 'caption');
  const states = of(run, 'state');
  const clears = fires.filter((f) => f.purpose === 'clear');
  const calEnd = states.find((s) => s.state === 'SENSE')?.t ?? 0;
  const detect = of(run, 'detect')[0]?.t ?? clears[0]?.t ?? calEnd;
  const rec = of(run, 'recovered')[0]?.t ?? NaN;
  const learned = captions.map((c) => /Learned wave speed (\d+)/.exec(c.text)).find(Boolean);
  let excess = { sensor: 0, cannon: 0, dt: 0 };
  for (const w of waves.filter((x) => x.t >= calEnd)) {
    const cal = waves.find((x) => x.t < calEnd && x.cannon === w.cannon);
    if (!cal) continue;
    w.arrivals.forEach((a, i) => {
      const dt = a - cal.arrivals[i];
      if (Number.isFinite(dt) && dt > excess.dt) excess = { sensor: i, cannon: w.cannon, dt };
    });
  }
  return {
    seed,
    run,
    fires,
    estimates: of(run, 'estimate'),
    waves,
    captions,
    states,
    calEnd,
    detect,
    actuate: clears[0]?.t ?? detect,
    clears,
    recovered: rec,
    learnedV: learned ? Number(learned[1]) : NaN,
    trueV: run.waveSpeed,
    excess,
  };
}

const record = (seed: number) => runOne(presetById('clean').make(seed), 'archhound').then((r) => derive(seed, r));

/** first seed (in order) whose run matches `ok`; falls back to the first run */
async function find(seeds: number[], ok: (r: Rec) => boolean): Promise<Rec> {
  const runs = await Promise.all(seeds.map(record));
  return runs.find(ok) ?? runs[0];
}

let main: Promise<Rec> | null = null;
let escalation: Promise<Rec> | null = null;

/** a clean-wall run that clears with one shot (the hero loop and chapters 1-5) */
export const mainRecording = () =>
  (main ??= find([1, 2, 3, 4, 5, 6, 7, 8], (r) => r.run.metrics.recovered && r.clears.length === 1));

/** a clean-wall run where the first shot does not clear (chapter 6, ADAPT) */
export const escalationRecording = () =>
  (escalation ??= find(
    Array.from({ length: 24 }, (_, i) => i + 9),
    (r) => r.run.metrics.recovered && r.captions.some((c) => c.text.startsWith('Still blocked')),
  ));

// ---- per-frame queries (pure functions of the recording and a time t) ----

export const traceAt = (r: Rec, arr: number[] | undefined, t: number) => {
  const tr = r.run.trace;
  if (!tr || !arr?.length) return 1;
  return arr[Math.max(0, Math.min(arr.length - 1, Math.round(t / tr.dt)))];
};

export const flowAt = (r: Rec, t: number) => traceAt(r, r.run.trace?.flow, t);
export const flowMeasAt = (r: Rec, t: number) => traceAt(r, r.run.trace?.flowMeas, t);
/** -1 not formed, 0 free, 1 partial, 2 full (first arch) */
export const archAt = (r: Rec, t: number) => traceAt(r, r.run.trace?.arch[0], t);

export const latestBefore = <T extends { t: number }>(xs: T[], t: number) => {
  let best: T | undefined;
  for (const x of xs) if (x.t <= t) best = x;
  return best;
};

export const stateAt = (r: Rec, t: number) => latestBefore(r.states, t)?.state ?? 'CALIBRATE';

export const fmtDt = (s: number) => (Math.abs(s) < 1e-3 ? `${(s * 1e6).toFixed(0)} µs` : `${(s * 1e3).toFixed(2)} ms`);
