import { GRID_S, GRID_T } from './geometry';

// LOCALIZE. A blockage adds delay to wall paths that pass near it. For each grid point b
// on the wall, the influence on cannon->sensor path (k,s) is exp(-e/eps) where
// e = D(k,b) + D(b,s) - D(k,s) is the excess path length through b. We fit the measured
// extra delays delta_ks = tau * I_ks(b) + c (tau >= 0, c a common offset) at every b
// and turn the residuals into a posterior over the wall.

export const GRID_N = GRID_T * GRID_S;
export const SIGMA_T = 0.04e-3; // assumed per-pair timing uncertainty, s

export interface PathTables {
  /** excess path e[g][k*M+s] for every grid point g */
  excess: Float32Array; // GRID_N * N * M
  N: number;
  M: number;
}

export interface Estimate {
  posterior: Float64Array; // GRID_N, sums to 1
  map: number; // argmax grid index
  confidence: number; // posterior mass within 0.6 m of the argmax
  used: number; // pairs used
  /** delta-chi2 between the best blockage fit and a no-blockage (offset-only) fit */
  evidence: number;
}

/**
 * delta: [k][s] measured extra delay (s), NaN = unusable.
 * prior: optional GRID_N weights (e.g. updated after a failed shot).
 * gridDist: GRID_N x GRID_N geodesic distances are expensive, so confidence uses a
 * caller-provided neighbourhood function.
 */
const influenceCache = new WeakMap<Float32Array, Map<number, Float32Array>>();
function influence(excess: Float32Array, eps: number): Float32Array {
  let m = influenceCache.get(excess);
  if (!m) influenceCache.set(excess, (m = new Map()));
  let I = m.get(eps);
  if (!I) {
    I = new Float32Array(excess.length);
    for (let i = 0; i < excess.length; i++) I[i] = Math.exp(-Math.max(0, excess[i]) / eps);
    m.set(eps, I);
  }
  return I;
}

export function localizeDelays(
  delta: number[][],
  tables: PathTables,
  eps: number,
  near: (a: number, b: number) => boolean,
  prior?: Float64Array,
): Estimate {
  const { N, M } = tables;
  const IT = influence(tables.excess, eps);
  const NM = N * M;
  const d = new Float64Array(NM);
  const ok = new Uint8Array(NM);
  let used = 0;
  for (let k = 0; k < N; k++)
    for (let s = 0; s < M; s++) {
      const v = delta[k][s];
      if (Number.isFinite(v)) {
        d[k * M + s] = v;
        ok[k * M + s] = 1;
        used++;
      }
    }
  const cost = new Float64Array(GRID_N);
  const cap = (3 * SIGMA_T) ** 2;
  // no-blockage hypothesis: a common offset only
  let mean = 0;
  for (let p = 0; p < NM; p++) if (ok[p]) mean += d[p];
  mean /= Math.max(1, used);
  // evidence uses a looser 6-sigma cap: a real arch delays a few paths by many sigma
  const capE = (6 * SIGMA_T) ** 2;
  let cost0 = 0;
  for (let p = 0; p < NM; p++) if (ok[p]) cost0 += Math.min((d[p] - mean) ** 2, capE);
  let bestFitE = Infinity;
  const use = new Uint8Array(NM);
  for (let g = 0; g < GRID_N; g++) {
    const I = IT.subarray(g * NM, (g + 1) * NM);
    // two passes: LS fit, then refit without gross outliers
    use.set(ok);
    let tau = 0, c = 0;
    for (let pass = 0; pass < 2; pass++) {
      let sII = 0, sI = 0, n = 0, sId = 0, sd = 0;
      for (let p = 0; p < NM; p++) {
        if (!use[p]) continue;
        sII += I[p] * I[p]; sI += I[p]; n++; sId += I[p] * d[p]; sd += d[p];
      }
      if (n < 3) break;
      const det = sII * n - sI * sI;
      tau = det > 1e-12 ? (sId * n - sI * sd) / det : 0;
      if (tau < 0) tau = 0;
      c = (sd - tau * sI) / n;
      if (pass === 0) {
        use.set(ok);
        for (let p = 0; p < NM; p++) if (use[p] && (d[p] - tau * I[p] - c) ** 2 > 9 * cap) use[p] = 0;
      }
    }
    let cst = 0;
    let cstE = 0;
    for (let p = 0; p < NM; p++)
      if (ok[p]) {
        const r2 = (d[p] - tau * I[p] - c) ** 2;
        cst += Math.min(r2, cap);
        cstE += Math.min(r2, capE);
      }
    cost[g] = cst;
    if (cstE < bestFitE) bestFitE = cstE;
  }
  let minC = Infinity;
  for (let g = 0; g < GRID_N; g++) minC = Math.min(minC, cost[g]);
  const post = new Float64Array(GRID_N);
  let sum = 0;
  for (let g = 0; g < GRID_N; g++) {
    post[g] = Math.exp(-(cost[g] - minC) / (2 * SIGMA_T * SIGMA_T)) * (prior ? prior[g] : 1);
    sum += post[g];
  }
  return { ...finish(post, sum, used, near), evidence: used >= 3 ? Math.max(0, cost0 - bestFitE) / (SIGMA_T * SIGMA_T) : 0 };
}

/** passive mode: arrival times of an unknown-time emission; fit t_s = t0 + D(b,s)/v + o_s */
export function localizeTdoa(
  arrivals: number[],
  dSensor: Float32Array, // GRID_N * M distances grid->sensor
  v: number,
  offsets: number[],
  near: (a: number, b: number) => boolean,
  prior?: Float64Array,
): Estimate {
  const M = arrivals.length;
  const okIdx = arrivals.map((t, s) => (Number.isFinite(t) ? s : -1)).filter((s) => s >= 0);
  const cost = new Float64Array(GRID_N);
  const cap = (3 * SIGMA_T) ** 2;
  for (let g = 0; g < GRID_N; g++) {
    let mean = 0;
    for (const s of okIdx) mean += arrivals[s] - dSensor[g * M + s] / v - offsets[s];
    mean /= Math.max(1, okIdx.length);
    let c = 0;
    for (const s of okIdx) c += Math.min((arrivals[s] - dSensor[g * M + s] / v - offsets[s] - mean) ** 2, cap);
    cost[g] = c;
  }
  let minC = Infinity;
  for (let g = 0; g < GRID_N; g++) minC = Math.min(minC, cost[g]);
  const post = new Float64Array(GRID_N);
  let sum = 0;
  for (let g = 0; g < GRID_N; g++) {
    post[g] = Math.exp(-(cost[g] - minC) / (2 * SIGMA_T * SIGMA_T)) * (prior ? prior[g] : 1);
    sum += post[g];
  }
  // passive: any coherent emission is itself evidence; compare against the worst grid fit
  let maxC = 0;
  for (let g = 0; g < GRID_N; g++) maxC = Math.max(maxC, cost[g]);
  return { ...finish(post, sum, okIdx.length, near), evidence: okIdx.length >= 3 ? (maxC - minC) / (SIGMA_T * SIGMA_T) : 0 };
}

function finish(post: Float64Array, sum: number, used: number, near: (a: number, b: number) => boolean): Omit<Estimate, 'evidence'> {
  if (!(sum > 0)) {
    post.fill(1 / GRID_N);
    sum = 1;
  } else for (let g = 0; g < GRID_N; g++) post[g] /= sum;
  let map = 0;
  for (let g = 1; g < GRID_N; g++) if (post[g] > post[map]) map = g;
  let conf = 0;
  for (let g = 0; g < GRID_N; g++) if (near(g, map)) conf += post[g];
  return { posterior: post, map, confidence: conf, used };
}
