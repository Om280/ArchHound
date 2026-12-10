import { wallLength } from './geometry';
import { presetById } from './presets';
import { rngFor, STREAM } from './rng';
import { runScenario } from './run';
import type { ControllerId, Metrics, ScenarioConfig } from './types';

// Monte Carlo: each trial re-seeds the scenario and randomizes blockage position(s) and
// noise level. Every controller sees exactly the same trial configs.

export function trialConfig(base: ScenarioConfig, i: number): ScenarioConfig {
  const r = rngFor(base.seed, STREAM.trial, i);
  const h = base.hopper;
  const S = wallLength(h);
  const noiseScale = 0.75 + 0.5 * r();
  return {
    ...base,
    seed: base.seed * 1000 + i,
    blockages: base.blockages.map((b) => ({
      ...b,
      // cohesive arches form in the converging section: anywhere on the cone, clear of the outlet lip
      at: { theta: -Math.PI + 2 * Math.PI * r(), s: h.H + 0.3 + (S - 0.4 - (h.H + 0.3)) * r() },
    })),
    wave: { ...base.wave, noise: base.wave.noise * noiseScale, jitter: base.wave.jitter * noiseScale },
  };
}

export const TIMER_CANDIDATES = [1.5, 2, 3, 4, 6, 8, 12];
export const TUNING_TRIALS = 40;

/** tune the timer interval for best mean time-to-clear, on seeds disjoint from evaluation */
export function tuneTimer(base: ScenarioConfig): { interval: number; scores: { interval: number; ttc: number }[] } {
  const tuneBase = { ...base, seed: base.seed + 7_919_000 };
  const scores = TIMER_CANDIDATES.map((interval) => {
    let ttc = 0;
    for (let i = 0; i < TUNING_TRIALS; i++) ttc += runScenario(trialConfig(tuneBase, i), 'timer', { record: false, timerInterval: interval }).metrics.timeToClear;
    return { interval, ttc: ttc / TUNING_TRIALS };
  });
  const best = scores.reduce((a, b) => (b.ttc < a.ttc ? b : a));
  return { interval: best.interval, scores };
}

export interface TrialRow extends Metrics {
  trial: number;
  controller: ControllerId;
}

export function runTrials(base: ScenarioConfig, controllers: ControllerId[], from: number, to: number, timerInterval: number): TrialRow[] {
  const rows: TrialRow[] = [];
  for (let i = from; i < to; i++) {
    const cfg = trialConfig(base, i);
    for (const c of controllers) rows.push({ trial: i, controller: c, ...runScenario(cfg, c, { record: false, timerInterval }).metrics });
  }
  return rows;
}

export interface Summary {
  controller: ControllerId;
  n: number;
  recoveryRate: number;
  ttcMean: number;
  ttcMedian: number;
  ttcP90: number;
  firingsPerClear: number;
  airMean: number;
  airCalibration: number;
  locErrorMean: number; // NaN when not applicable
  locErrorMedian: number;
}

const q = (xs: number[], p: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export function summarize(rows: TrialRow[], controllers: ControllerId[]): Summary[] {
  return controllers.map((c) => {
    const r = rows.filter((x) => x.controller === c);
    const cleared = r.filter((x) => x.recovered);
    const loc = r.map((x) => x.locError).filter(Number.isFinite);
    return {
      controller: c,
      n: r.length,
      recoveryRate: cleared.length / Math.max(1, r.length),
      ttcMean: mean(r.map((x) => x.timeToClear)),
      ttcMedian: q(r.map((x) => x.timeToClear), 0.5),
      ttcP90: q(r.map((x) => x.timeToClear), 0.9),
      firingsPerClear: r.reduce((a, x) => a + x.firings, 0) / Math.max(1, cleared.length),
      airMean: mean(r.map((x) => x.air)),
      airCalibration: mean(r.map((x) => x.airCalibration)),
      locErrorMean: mean(loc),
      locErrorMedian: q(loc, 0.5),
    };
  });
}

// ---- sweeps ----
export type SweepParam = 'noise' | 'sensors' | 'calibration' | 'fill';
export const SWEEPS: Record<SweepParam, { label: string; values: number[]; unit: string }> = {
  noise: { label: 'Sensor noise', values: [0.005, 0.01, 0.02, 0.03, 0.05, 0.08, 0.12], unit: 'amplitude' },
  sensors: { label: 'Number of sensors', values: [3, 4, 5, 6, 8, 10], unit: 'sensors' },
  calibration: { label: 'Calibration', values: [0, 1], unit: 'off / on' },
  fill: { label: 'Fill level', values: [0.1, 0.3, 0.5, 0.7, 0.9], unit: 'fraction' },
};

/** apply one sweep value to a base config. 'calibration' is handled by controller choice instead. */
export function applySweep(base: ScenarioConfig, p: SweepParam, v: number): ScenarioConfig {
  const c: ScenarioConfig = structuredClone(base);
  if (p === 'noise') c.wave.noise = v;
  if (p === 'fill') c.fill = v;
  if (p === 'sensors') {
    // evenly staggered on two rings: upper ring on the cylinder, lower ring on the cone
    c.sensors = Array.from({ length: v }, (_, i) => ({
      at: { theta: -Math.PI + (2 * Math.PI * (i + 0.5)) / v, s: i % 2 ? 6.4 : 3.3 },
      alive: true,
    }));
  }
  return c;
}

export const defaultBase = (presetId = 'clean', seed = 1) => presetById(presetId).make(seed);
