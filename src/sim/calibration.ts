// CALIBRATE: from known cannon pulses, learn the vessel's wave speed and per-sensor /
// per-cannon timing offsets (least squares), and keep every pair's measured arrival
// as its baseline for later cross-comparison.

export interface Calibration {
  v: number; // learned wave speed, m/s
  sensorOffset: number[]; // s
  cannonOffset: number[]; // s (gauge: sum = 0)
  baseline: number[][]; // [cannon][sensor] measured arrival, s (NaN if unusable)
  alive: boolean[]; // sensors that produced usable calibration arrivals
  rmsResidual: number; // s
}

export const SNR_GATE = 6;

/** solve A x = b in place (small dense system, partial pivoting) */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    const d = A[c][c] || 1e-18;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / (A[r][r] || 1e-18);
  }
  return x;
}

/**
 * Fit t_ks = d_ks * u + o_s + c_k  (u = 1/v), gauge sum(c) = 0, over usable pairs.
 * arrivals/snr are [cannon][sensor]; dist is the geodesic table [cannon][sensor].
 */
export function fitCalibration(arrivals: number[][], snr: number[][], dist: number[][]): Calibration {
  const N = arrivals.length;
  const M = arrivals[0].length;
  const alive = Array.from({ length: M }, (_, s) => {
    let good = 0;
    for (let k = 0; k < N; k++) if (snr[k][s] >= SNR_GATE) good++;
    return good >= Math.ceil(N / 2);
  });
  const P = 1 + M + N; // unknowns: u, o_0..o_M-1, c_0..c_N-1
  const A = Array.from({ length: P + 1 }, () => new Array(P).fill(0));
  const b = new Array(P + 1).fill(0);
  const rows: { k: number; s: number }[] = [];
  for (let k = 0; k < N; k++)
    for (let s = 0; s < M; s++) {
      if (!alive[s] || snr[k][s] < SNR_GATE) continue;
      rows.push({ k, s });
      const idx = [0, 1 + s, 1 + M + k];
      const val = [dist[k][s], 1, 1];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) A[idx[i]][idx[j]] += val[i] * val[j];
        b[idx[i]] += val[i] * arrivals[k][s];
      }
    }
  // gauge row sum(c) = 0 folded in as a penalty, plus tiny ridge on dead sensors
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) A[1 + M + k][1 + M + j] += 1;
  for (let s = 0; s < M; s++) if (!alive[s]) A[1 + s][1 + s] += 1;
  const x = solve(A.slice(0, P), b.slice(0, P));
  const u = x[0];
  const sensorOffset = x.slice(1, 1 + M);
  const cannonOffset = x.slice(1 + M);
  let ss = 0;
  for (const { k, s } of rows) ss += (arrivals[k][s] - (dist[k][s] * u + sensorOffset[s] + cannonOffset[k])) ** 2;
  const baseline = arrivals.map((row, k) => row.map((t, s) => (alive[s] && snr[k][s] >= SNR_GATE ? t : NaN)));
  return { v: 1 / u, sensorOffset, cannonOffset, baseline, alive, rmsResidual: Math.sqrt(ss / Math.max(1, rows.length)) };
}
