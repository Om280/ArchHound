import type { Calibration } from './calibration';
import type { Estimate } from './localize';
import type { ControllerId, CtrlState } from './types';

// Every controller is a generator over the same plant interface. It yields how many
// seconds to wait; the plant advances physics and resumes it. Same sensors, same
// actuators, same detection rule for everyone.

export const PHYS = {
  dt: 0.05,
  nominalFlow: 20, // kg/s
  flowTau: 0.4, // hopper discharge response, s
  loadcellNoise: 0.02, // fraction of nominal
  detectLevel: 0.6, // blockage declared when flow < 60% ...
  detectHold: 1.0, // ... for 1 s
  recoverLevel: 0.8, // recovered when flow > 80% ...
  recoverHold: 3.0, // ... sustained 3 s
  measureWindow: 1.5, // s, ArchHound MEASURE wait after a shot (flow settles in ~0.7 s)
  rechargeTime: 6, // one empty tank refills in 6 s from the shared header
  airPerShot: 0.9, // Nm3 per full-energy shot (150 L at 6 bar)
  interrogationEnergy: 0.04,
  interrogationReps: 2,
  interrogationTime: 0.25, // s for one round of pilot pulses
  calibrationEnergy: 0.1,
  calibrationReps: 8, // one-off commissioning: many small known pulses per cannon
  breakK: { full: 2.1, partial: 3.4 },
  breakLength: 1.0, // m, energy delivered to an arch decays as exp(-d / L)
  vNominalFill: 0.5, // uncalibrated controllers assume this fill level
} as const;

export function breakProb(distance: number, energy: number, state: 'full' | 'partial'): number {
  return 1 - Math.exp(-PHYS.breakK[state] * energy * Math.exp(-distance / PHYS.breakLength));
}

export interface Plant {
  t: number;
  nCannons: number;
  flow(): number; // filtered load-cell reading, fraction of nominal
  lowFor(): number; // seconds the reading has been below the detection level
  resetDetect(): void;
  ready(k: number): boolean;
  fire(k: number, energy: number): boolean;
  state(s: CtrlState): void;
  caption(text: string): void;
  detected(): void;
  recovered(): void;
  calibrate(): Calibration;
  /** one interrogation round (or passive listening); returns posterior using cal (null = nominal model) */
  localize(cal: Calibration | null, prior?: Float64Array): Estimate;
  /** expected probability that cannon k at energy E breaks the arch, under a posterior */
  expectedBreak(post: Float64Array, k: number, energy: number): number;
  /** the cannon closest to a grid point */
  nearestCannon(g: number): number;
  /** prior after a failed shot: P(b) * (1 - p_break(k, b, E)) */
  failedShotPrior(post: Float64Array, shots: { k: number; e: number }[]): Float64Array;
}

type Gen = Generator<number, void, void>;

// Fire the two best cannons when the best one alone is less likely than this to break the arch.
// Tuned like the timer interval: on clean-preset tuning seeds disjoint from evaluation
// (0.3-0.6 -> median 1.95 s; 0.7 -> 0.75 s at the same air; higher values add nothing).
const FAN_BELOW = 0.7;
const EARLY_DIP = 0.85; // flow fraction that triggers an early wall interrogation
// delta-chi2 of "blockage signature" vs "no blockage". Set from the no-signature distribution
// on the clean/noisy presets (calibrated: median 0.8 clean, 7 noisy) so false confirmations are rare.
const EVIDENCE_GATE = 20;

function* waitForBlockage(p: Plant): Gen {
  p.state('SENSE');
  while (p.lowFor() < PHYS.detectHold) yield PHYS.dt;
  p.detected();
}

const recoveredNow = (p: Plant) => p.flow() > PHYS.recoverLevel;

/** A: fixed timer sequence; fires cannons in turn every `interval` seconds, regardless. */
function* timer(p: Plant, interval: number): Gen {
  let k = 0;
  p.state('SENSE');
  for (;;) {
    yield interval;
    while (!p.ready(k)) yield PHYS.dt;
    p.state('ACTUATE');
    p.fire(k, 1);
    p.state('SENSE');
    k = (k + 1) % p.nCannons;
  }
}

/** B: detect, then fire all cannons; if flow has not recovered after a tuned wait, refire every ready tank. */
// Retry wait, tuned on clean-preset tuning seeds (1-10 s give identical results: the tail is set by
// the shared air header refilling all four tanks at once, ~24 s, not by this wait).
const FIREALL_RETRY = 3;
function* fireAll(p: Plant): Gen {
  for (;;) {
    yield* waitForBlockage(p);
    p.caption('Flow dropped. Firing every cannon.');
    for (;;) {
      p.state('ACTUATE');
      let fired = 0;
      for (let k = 0; k < p.nCannons; k++) if (p.ready(k) && p.fire(k, 1)) fired++;
      if (!fired) {
        yield PHYS.dt;
        continue;
      }
      p.state('MEASURE');
      yield FIREALL_RETRY;
      if (recoveredNow(p)) {
        p.recovered();
        p.resetDetect();
        break;
      }
      p.caption('Still blocked. Refiring every ready cannon.');
    }
  }
}

/** C: detect, localize once with the nominal wave speed (no calibration), fire the nearest cannon. Open loop. */
function* nominal(p: Plant): Gen {
  for (;;) {
    yield* waitForBlockage(p);
    p.state('LOCALIZE');
    const est = p.localize(null);
    yield PHYS.interrogationTime;
    const k = p.nearestCannon(est.map);
    p.state('ACTUATE');
    while (!p.ready(k)) yield PHYS.dt;
    p.fire(k, 1);
    p.caption(`Fired cannon ${k + 1} at the nominal-model estimate.`);
    p.resetDetect();
    p.state('SENSE');
    yield PHYS.detectHold;
    if (recoveredNow(p)) p.recovered();
  }
}

/** D (and E with calibrate=false): the full closed loop. */
function* archhound(p: Plant, calibrate: boolean): Gen {
  let cal: Calibration | null = null;
  if (calibrate) {
    p.state('CALIBRATE');
    p.caption('Calibrating: each cannon fires small known pulses so the controller can learn this vessel.');
    cal = p.calibrate();
    yield PHYS.calibrationReps * p.nCannons * 0.1;
    const dead = cal.alive.filter((a) => !a).length;
    p.caption(`Learned wave speed ${cal.v.toFixed(0)} m/s${dead ? `, ${dead} sensor${dead > 1 ? 's' : ''} flagged dead` : ''}.`);
  }
  for (;;) {
    // SENSE: the load-cell rule (flow < 60% for 1 s) is the fallback. An early dip below
    // EARLY_DIP triggers one interrogation; if the wall signature confirms a blockage,
    // act now instead of waiting out the hold.
    p.state('SENSE');
    let early: Estimate | null = null;
    let probed = false;
    while (p.lowFor() < PHYS.detectHold) {
      if (p.flow() > 0.9) probed = false;
      // Early confirmation needs a learned baseline: without calibration the controller cannot tell
      // an arch signature from its own model error (no-blockage evidence median ~37 vs ~1 calibrated).
      if (cal && !probed && p.flow() < EARLY_DIP) {
        probed = true;
        p.state('LOCALIZE');
        const est = p.localize(cal);
        yield PHYS.interrogationTime;
        if (est.evidence > EVIDENCE_GATE) {
          early = est;
          break;
        }
        p.caption('Flow dipped but the wall signature is inconclusive. Watching the load cell.');
        p.state('SENSE');
      }
      yield PHYS.dt;
    }
    p.detected();
    p.caption(early ? 'Flow dipping and the wall signature confirms an arch. Acting early.' : 'Load cell flow below 60% for 1 s. Blockage detected.');
    let prior: Float64Array | undefined;
    let attempt = 0;
    for (;;) {
      let est: Estimate;
      if (early) {
        est = early;
        early = null;
      } else {
        p.state('LOCALIZE');
        est = p.localize(cal, prior);
        yield PHYS.interrogationTime;
      }
      // rank cannons by expected break probability under the posterior
      const rank = Array.from({ length: p.nCannons }, (_, k) => ({ k, pe: p.expectedBreak(est.posterior, k, 1) })).sort(
        (a, b) => b.pe - a.pe,
      );
      // safety: at most one shot per cannon per recharge; fan out when unsure or after failures
      const fan = attempt >= 3 ? p.nCannons : attempt >= 1 || rank[0].pe < FAN_BELOW ? 2 : 1;
      const shots: { k: number; e: number }[] = [];
      p.state('ACTUATE');
      for (const { k } of rank) {
        if (shots.length >= fan) break;
        if (!p.ready(k)) continue;
        if (p.fire(k, 1)) shots.push({ k, e: 1 });
      }
      if (!shots.length) {
        yield PHYS.dt;
        continue;
      }
      p.caption(
        `Fired cannon${shots.length > 1 ? 's' : ''} ${shots.map((s) => s.k + 1).join(' + ')} (confidence ${(est.confidence * 100).toFixed(0)}%).`,
      );
      p.state('MEASURE');
      yield PHYS.measureWindow;
      if (recoveredNow(p)) {
        p.caption('Flow recovered.');
        p.recovered();
        p.resetDetect();
        break;
      }
      p.state('ADAPT');
      p.caption('Still blocked. Ruling out where that shot would have worked, escalating.');
      prior = p.failedShotPrior(est.posterior, shots);
      attempt++;
      yield PHYS.dt;
    }
  }
}

export function makeController(id: ControllerId, p: Plant, timerInterval: number): Gen {
  switch (id) {
    case 'timer':
      return timer(p, timerInterval);
    case 'fireAll':
      return fireAll(p);
    case 'nominal':
      return nominal(p);
    case 'archhound':
      return archhound(p, true);
    case 'ablation':
      return archhound(p, false);
  }
}

export const CONTROLLERS: { id: ControllerId; label: string; short: string; blurb: string }[] = [
  { id: 'timer', label: 'A · Fixed timer', short: 'Timer', blurb: 'Fires cannons in sequence on a tuned interval, blockage or not.' },
  { id: 'fireAll', label: 'B · Detect → fire all', short: 'Fire-all', blurb: 'Waits for a flow drop, then fires every cannon.' },
  { id: 'nominal', label: 'C · Detect → one cannon (nominal)', short: 'Nominal', blurb: 'Localizes with textbook wave speed, fires the nearest cannon once.' },
  { id: 'archhound', label: 'D · ArchHound', short: 'ArchHound', blurb: 'Calibrate, sense, localize, actuate, measure, adapt.' },
  { id: 'ablation', label: 'E · ArchHound, no calibration', short: 'No-cal', blurb: 'The full loop with calibration switched off.' },
];
