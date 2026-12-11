import { gauss, type Rng } from './rng';

// Realistic mode: non-ideal plant effects layered on the idealised model. Off by default, and when it is
// off no extra random draw is made, so idealised results are bit-identical to before. The constants are
// plausible engineering values, not fitted to a plant, and were not tuned against any controller.
export const REAL = {
  // sensors
  corrNoise: 2.5, // low-frequency (correlated) noise rms, in units of the white-noise level
  corrTau: 0.4e-3, // correlation time of that noise, s
  spikeProb: 0.12, // chance per measurement window of one impulsive disturbance (nearby machinery)
  spikeAmp: 6, // spike amplitude, in units of the white-noise level
  valveJitter: 0.04e-3, // per-shot valve timing jitter, s (1 sigma)
  // wave medium
  speedDrift: 0.02, // thermal/loading drift of wave speed between calibration and operation (1 sigma, fraction)
  fillFall: 0.004, // fill fraction lost per second of discharge
  // cannons
  cannonEnergySd: 0.12, // unit-to-unit energy variation (log-normal sigma)
  // arches
  cohesionSd: 0.3, // arch-to-arch cohesion variation (log-normal sigma); higher = harder to break
  partialBreak: 0.3, // chance a broken full arch only drops to a partial arch
  reformProb: 0.15, // chance a freed arch re-forms at the same spot
  reformMin: 1.0,
  reformMax: 3.0, // s
  maxReforms: 2,
  // load cell
  lcLag: 0.3, // s, extra first-order lag
  lcNoise: 0.035, // fraction of nominal (idealised: 0.02)
  lcDrift: 0.03, // slow zero drift amplitude
  lcShock: 0.22, // firing-shock disturbance amplitude
  lcShockTau: 0.35, // s
} as const;

/** add low-frequency noise (first-order filtered Gaussian) with the given rms */
export function addCorrelatedNoise(out: Float32Array, rms: number, tau: number, fs: number, r: Rng) {
  const a = Math.exp(-1 / (fs * tau));
  const b = Math.sqrt(1 - a * a);
  let x = gauss(r);
  for (let n = 0; n < out.length; n++) {
    x = a * x + b * gauss(r);
    out[n] += rms * x;
  }
}

/** one impulsive disturbance (short two-sided burst) at a random position, with probability `prob` */
export function maybeSpike(out: Float32Array, amp: number, prob: number, r: Rng) {
  if (r() >= prob) return;
  const c = Math.floor(r() * out.length);
  const sign = r() < 0.5 ? -1 : 1;
  for (let i = 0; i < 6 && c + i < out.length; i++) out[c + i] += sign * amp * Math.exp(-i / 2) * (i % 2 ? -1 : 1);
}
