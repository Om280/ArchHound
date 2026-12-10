import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RepeatWrapping, ClampToEdgeWrapping } from 'three';
import { PHYS } from '../sim/controllers';
import { geodesic, wallLength } from '../sim/geometry';
import type { CtrlState, HopperGeom, RunResult, ScenarioConfig, SimEvent, WallPoint } from '../sim/types';

// Everything a pane needs, derived once per RunResult so the per-frame code only indexes arrays.

/** visual wave speed along the wall, m per second of playback (the real wave is ~2 km/s) */
export const VIS_SPEED = 12;
export const WAVE_MAX_AGE = 0.95;

type Ev<K extends SimEvent['kind']> = Extract<SimEvent, { kind: K }>;
export type FireEv = Ev<'fire'>;
export type EstimateEv = Ev<'estimate'>;
export type WavesEv = Ev<'waves'>;

export interface RunView {
  run: RunResult;
  cfg: ScenarioConfig;
  L: number;
  fires: FireEv[];
  firesBy: FireEv[][]; // per cannon
  fireT: Float64Array;
  states: Ev<'state'>[];
  estimates: EstimateEv[];
  waves: WavesEv[];
  captions: { t: number; text: string; tone: 'info' | 'fire' | 'ok' | 'bad' }[];
  ticks: { t: number; kind: 'clear' | 'detect' | 'recovered' | 'estimate' }[];
  /** prefix integral of true flow (fraction * s), per trace step */
  flowQ: Float64Array;
  /** per trace step: height of the highest full arch, or -1 */
  blockY: Float32Array;
  /** per trace step: when the current full-arch streak began, or -1 */
  blockSince: Float32Array;
  /** time at which recovery is reached (onset + timeToClear), Infinity if never */
  clearAt: number;
  sensorDist: number[][]; // [cannon][sensor] geodesic, m
}

export const lastAt = <T extends { t: number }>(arr: T[], t: number): number => {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (arr[m].t <= t) {
      ans = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return ans;
};

export const stepAt = (rv: RunView, t: number) => {
  const tr = rv.run.trace!;
  return Math.max(0, Math.min(tr.flow.length - 1, Math.floor(t / tr.dt)));
};

export const stateAt = (rv: RunView, t: number): CtrlState | null => {
  const i = lastAt(rv.states, t);
  return i < 0 ? null : rv.states[i].state;
};

export const wallY = (h: HopperGeom, s: number) => {
  const L = Math.hypot(h.Hc, h.R - h.r0);
  return s <= h.H ? h.Hc + h.H - s : h.Hc - ((s - h.H) * h.Hc) / L;
};

const STATE_TEXT: Record<CtrlState, string> = {
  CALIBRATE: 'Calibrating against known pulses.',
  SENSE: 'Watching the load cell.',
  LOCALIZE: 'Interrogating the wall with small pulses from each cannon.',
  ACTUATE: 'Firing.',
  MEASURE: 'Measuring: is flow coming back?',
  ADAPT: 'Not cleared yet. Adapting the plan.',
};

const deg = (th: number) => `${Math.round((((th * 180) / Math.PI) % 360 + 360) % 360)}°`;

export function buildRunView(run: RunResult): RunView {
  const cfg = run.config;
  const h = cfg.hopper;
  const tr = run.trace!;
  const fires: FireEv[] = [];
  const states: Ev<'state'>[] = [];
  const estimates: EstimateEv[] = [];
  const waves: WavesEv[] = [];
  const real: { t: number; text: string }[] = [];
  for (const e of run.events) {
    if (e.kind === 'fire') fires.push(e);
    else if (e.kind === 'state') states.push(e);
    else if (e.kind === 'estimate') estimates.push(e);
    else if (e.kind === 'waves') waves.push(e);
    else if (e.kind === 'caption') real.push(e);
  }
  const near = (t: number) => real.some((c) => Math.abs(c.t - t) < 0.06);
  const caps: RunView['captions'] = real.map((c) => ({
    ...c,
    tone: /recovered/i.test(c.text) ? 'ok' : /^Fired|Firing/.test(c.text) ? 'fire' : 'info',
  }));
  for (const e of run.events) {
    if (e.kind === 'state' && !near(e.t)) caps.push({ t: e.t, text: STATE_TEXT[e.state], tone: 'info' });
    else if (e.kind === 'fire' && e.purpose === 'clear' && !near(e.t))
      caps.push({
        t: e.t,
        text: run.controller === 'timer' ? `Cannon ${e.cannon + 1} fires on schedule, blockage or not.` : `Cannon ${e.cannon + 1} fires a clearing shot.`,
        tone: 'fire',
      });
    else if (e.kind === 'detect' && !near(e.t)) caps.push({ t: e.t, text: 'Blockage detected: load-cell flow below 60% for 1 s.', tone: 'bad' });
    else if (e.kind === 'break') caps.push({ t: e.t + 0.01, text: `The arch breaks (cannon ${e.cannon + 1}). Material starts to move.`, tone: 'ok' });
    else if (e.kind === 'recovered' && !near(e.t)) caps.push({ t: e.t, text: 'Flow recovered.', tone: 'ok' });
    else if (e.kind === 'estimate' && !near(e.t))
      caps.push({ t: e.t + 0.005, text: `Estimate: arch near ${deg(e.point.theta)}, ${e.point.s.toFixed(1)} m down the wall (confidence ${(e.confidence * 100).toFixed(0)}%).`, tone: 'info' });
  }
  // arch onset is ground truth from the scenario, shown so viewers know when the problem starts
  tr.arch.forEach((a) => {
    const k = a.findIndex((v) => v >= 1);
    if (k >= 0) caps.push({ t: k * tr.dt, text: 'An arch forms on the cone wall. Material above it stops moving.', tone: 'bad' });
  });
  caps.sort((a, b) => a.t - b.t);
  // drop exact repeats in a row
  const captions = caps.filter((c, i) => i === 0 || c.text !== caps[i - 1].text);

  const ticks: RunView['ticks'] = [];
  for (const e of run.events) {
    if (e.kind === 'fire' && e.purpose === 'clear') ticks.push({ t: e.t, kind: 'clear' });
    else if (e.kind === 'detect' || e.kind === 'recovered' || e.kind === 'estimate') ticks.push({ t: e.t, kind: e.kind });
  }

  const n = tr.flow.length;
  const flowQ = new Float64Array(n);
  for (let i = 1; i < n; i++) flowQ[i] = flowQ[i - 1] + tr.flow[i - 1] * tr.dt;
  const blockY = new Float32Array(n).fill(-1);
  const blockSince = new Float32Array(n).fill(-1);
  const ys = cfg.blockages.map((b) => wallY(h, b.at.s));
  for (let i = 0; i < n; i++) {
    let y = -1;
    tr.arch.forEach((a, k) => {
      if (a[i] === 2 && k < ys.length) y = Math.max(y, ys[k]);
    });
    blockY[i] = y;
    if (y >= 0) blockSince[i] = i > 0 && blockSince[i - 1] >= 0 ? blockSince[i - 1] : i * tr.dt;
  }

  const firesBy: FireEv[][] = cfg.cannons.map(() => []);
  for (const f of fires) firesBy[f.cannon]?.push(f);
  return {
    run,
    cfg,
    L: wallLength(h),
    fires,
    firesBy,
    fireT: Float64Array.from(fires.map((f) => f.t)),
    states,
    estimates,
    waves,
    captions,
    ticks,
    flowQ,
    blockY,
    blockSince,
    clearAt: run.metrics.recovered ? cfg.onset + run.metrics.timeToClear : Infinity,
    sensorDist: cfg.cannons.map((c) => cfg.sensors.map((s) => geodesic(h, c, s.at))),
  };
}

/** geodesic distance from a wall point to the nearest true blockage */
export const errorTo = (cfg: ScenarioConfig, p: WallPoint) => Math.min(...cfg.blockages.map((b) => geodesic(cfg.hopper, p, b.at)));

// ---- distance textures for the wall ripple (cached per hopper + cannon layout)
export const DIST_W = 64;
export const DIST_H = 40;
const distCache = new Map<string, DataTexture>();
export function distanceTexture(cfg: ScenarioConfig): DataTexture {
  const key = JSON.stringify([cfg.hopper, cfg.cannons]);
  const hit = distCache.get(key);
  if (hit) return hit;
  const h = cfg.hopper;
  const L = wallLength(h);
  const N = cfg.cannons.length;
  const data = new Uint16Array(DIST_W * DIST_H * N);
  cfg.cannons.forEach((c, k) => {
    for (let j = 0; j < DIST_H; j++)
      for (let i = 0; i < DIST_W; i++) {
        const p = { theta: ((i + 0.5) / DIST_W) * 2 * Math.PI, s: ((j + 0.5) / DIST_H) * L };
        data[(k * DIST_H + j) * DIST_W + i] = DataUtils.toHalfFloat(geodesic(h, c, p));
      }
  });
  const tex = new DataTexture(data, DIST_W, DIST_H * N, RedFormat, HalfFloatType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  if (distCache.size > 8) distCache.clear();
  distCache.set(key, tex);
  return tex;
}

/** calibration air used up to t (calibration is a one-off cost, shown apart from operating air) */
export const calAirAt = (rv: RunView, t: number) => {
  let a = 0;
  for (const f of rv.fires) {
    if (f.t > t) break;
    if (f.purpose === 'calibrate') a += f.energy * PHYS.airPerShot;
  }
  return a;
};
