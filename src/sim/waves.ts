import { gauss, type Rng } from './rng';

// Reduced-order wall-wave model: each cannon->sensor arrival is a Gabor pulse.
export const FS = 50_000; // sensor sample rate, Hz
export const F0 = 4_000; // pulse centre frequency, Hz
export const SIGMA0 = 0.25e-3; // pulse envelope width at the source, s
export const WIN = 250; // samples per measurement window (5 ms)
export const WIN_LEAD = 2.5e-3; // window starts this long before the search centre

export const pulseSigma = (d: number, dispersion: number) => SIGMA0 * Math.sqrt(1 + (d / dispersion) ** 2);
export const pulseAmp = (d: number, energy: number, atten: number) => (Math.sqrt(energy) * Math.exp(-atten * d)) / Math.sqrt(0.5 + d);

/** add a pulse arriving at `ta` (s, relative to window start) into `out` */
export function addPulse(out: Float32Array, ta: number, amp: number, sigma: number) {
  const c = ta * FS;
  const half = Math.ceil(4 * sigma * FS);
  const lo = Math.max(0, Math.floor(c - half));
  const hi = Math.min(out.length - 1, Math.ceil(c + half));
  for (let n = lo; n <= hi; n++) {
    const dt = n / FS - ta;
    out[n] += amp * Math.exp((-dt * dt) / (2 * sigma * sigma)) * Math.cos(2 * Math.PI * F0 * dt);
  }
}

export function addNoise(out: Float32Array, noise: number, r: Rng) {
  for (let n = 0; n < out.length; n++) out[n] += noise * gauss(r);
}

/**
 * Envelope matched filter: correlate with a complex Gabor template of width `sigma`,
 * take the magnitude (so no cycle skips), parabolic sub-sample peak.
 * Searches arrival times in [from, to] (s, relative to window start).
 * Returns arrival time and an SNR estimate (peak / noise-only correlation level).
 */
export function measureArrival(x: Float32Array, from: number, to: number, sigma: number): { t: number; snr: number } {
  const half = Math.ceil(3 * sigma * FS);
  const tw = new Float32Array(2 * half + 1);
  const tc = new Float32Array(2 * half + 1);
  const ts = new Float32Array(2 * half + 1);
  let energy = 0;
  for (let i = -half; i <= half; i++) {
    const dt = i / FS;
    const g = Math.exp((-dt * dt) / (2 * sigma * sigma));
    tw[i + half] = g;
    tc[i + half] = g * Math.cos(2 * Math.PI * F0 * dt);
    ts[i + half] = g * Math.sin(2 * Math.PI * F0 * dt);
    energy += g * g;
  }
  // robust noise estimate over the whole window (pulse occupies a small fraction of it)
  const abs = Array.from(x, Math.abs).sort((a, b) => a - b);
  const noiseStd = Math.max(1e-9, 1.4826 * abs[abs.length >> 1]);
  const lo = Math.max(half, Math.floor(from * FS));
  const hi = Math.min(x.length - 1 - half, Math.ceil(to * FS));
  const mag = new Float32Array(hi - lo + 1);
  let best = 0;
  for (let c = lo; c <= hi; c++) {
    let I = 0;
    let Q = 0;
    for (let i = -half; i <= half; i++) {
      const v = x[c + i];
      I += v * tc[i + half];
      Q += v * ts[i + half];
    }
    const m = Math.hypot(I, Q);
    mag[c - lo] = m;
    if (m > mag[best]) best = c - lo;
  }
  let off = 0;
  if (best > 0 && best < mag.length - 1) {
    const a = mag[best - 1], b = mag[best], cc = mag[best + 1];
    const den = a - 2 * b + cc;
    if (den < 0) off = (0.5 * (a - cc)) / den;
  }
  // noise-only magnitude of a complex correlator ~ noiseStd * sqrt(energy / 2) * sqrt(pi/2)
  const snr = mag[best] / (noiseStd * Math.sqrt(energy / 2));
  return { t: (lo + best + off) / FS, snr };
}
