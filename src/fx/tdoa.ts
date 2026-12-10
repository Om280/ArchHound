// Time-difference-of-arrival localization in 2D, the same idea ArchHound uses on the wall.
// Unknowns: source (x, y) and emission time T0 (all in px; times are pre-multiplied by speed).

export interface Sensor {
  x: number;
  y: number;
  /** arrival time × wave speed (px) */
  tau: number;
}

/** Gauss-Newton from the first-arriving sensor; returns every iterate so callers can animate the fit. */
export function localize(sensors: Sensor[], iters = 6): { x: number; y: number }[] {
  const first = sensors.reduce((a, b) => (b.tau < a.tau ? b : a));
  let x = first.x + 1;
  let y = first.y + 1;
  let t0 = first.tau;
  const path = [{ x, y }];
  for (let it = 0; it < iters; it++) {
    // normal equations JᵀJ δ = -Jᵀr for r_i = tau_i - T0 - |s_i - p|
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const b = [0, 0, 0];
    for (const s of sensors) {
      const d = Math.hypot(x - s.x, y - s.y) || 1e-6;
      const r = s.tau - t0 - d;
      const J = [-(x - s.x) / d, -(y - s.y) / d, -1];
      for (let i = 0; i < 3; i++) {
        b[i] -= J[i] * r;
        for (let j = 0; j < 3; j++) A[i * 3 + j] += J[i] * J[j];
      }
    }
    const dlt = solve3(A, b);
    if (!dlt) break;
    x += dlt[0];
    y += dlt[1];
    t0 += dlt[2];
    path.push({ x, y });
    if (Math.hypot(dlt[0], dlt[1]) < 0.05) break;
  }
  return path;
}

function solve3(m: number[], b: number[]): number[] | null {
  const [a, bb, c, d, e, f, g, h, i] = m;
  const det = a * (e * i - f * h) - bb * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-9) return null;
  const inv = [e * i - f * h, c * h - bb * i, bb * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, bb * g - a * h, a * e - bb * d];
  return [0, 1, 2].map((r) => (inv[r * 3] * b[0] + inv[r * 3 + 1] * b[1] + inv[r * 3 + 2] * b[2]) / det);
}
