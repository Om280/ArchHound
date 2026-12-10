import { describe, expect, it } from 'vitest';
import { fromXYZ, geodesic, toXYZ, wallLength } from './geometry';

const h = { R: 1.5, H: 4, Hc: 3, r0: 0.3 };

// brute-force reference: shortest path on a fine graph over the wall
function bruteForce(a: { theta: number; s: number }, b: { theta: number; s: number }) {
  // Dense sampling of the seam for mixed paths, and straight lines otherwise, is what
  // geodesic does; here we instead walk a Dijkstra over a fine 3D mesh of the wall.
  const NT = 160, NS = 120, S = wallLength(h);
  const idx = (i: number, j: number) => j * NT + ((i + NT) % NT);
  const pts: [number, number, number][] = [];
  for (let j = 0; j <= NS; j++) for (let i = 0; i < NT; i++) pts.push(toXYZ(h, { theta: (2 * Math.PI * i) / NT, s: (S * j) / NS }));
  const near = (p: { theta: number; s: number }) => {
    const i = Math.round(((p.theta + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / NT)) % NT;
    return idx(i, Math.round((p.s / S) * NS));
  };
  const dist = new Float64Array(pts.length).fill(Infinity);
  const done = new Uint8Array(pts.length);
  const src = near(a), dst = near(b);
  dist[src] = 0;
  const d3 = (u: number, v: number) => Math.hypot(pts[u][0] - pts[v][0], pts[u][1] - pts[v][1], pts[u][2] - pts[v][2]);
  for (;;) {
    let u = -1, best = Infinity;
    for (let k = 0; k < pts.length; k++) if (!done[k] && dist[k] < best) { best = dist[k]; u = k; }
    if (u < 0 || u === dst) break;
    done[u] = 1;
    const i = u % NT, j = Math.floor(u / NT);
    for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) {
      if (!di && !dj) continue;
      const jj = j + dj;
      if (jj < 0 || jj > NS) continue;
      const v = idx(i + di, jj);
      const nd = dist[u] + d3(u, v);
      if (nd < dist[v]) dist[v] = nd;
    }
  }
  return dist[dst];
}

describe('geometry', () => {
  it('round-trips wall <-> xyz', () => {
    for (const p of [{ theta: 0.3, s: 1 }, { theta: -2, s: 5.5 }, { theta: 3, s: 4 }]) {
      const q = fromXYZ(h, ...toXYZ(h, p));
      expect(q.theta).toBeCloseTo(p.theta, 6);
      expect(q.s).toBeCloseTo(p.s, 6);
    }
  });

  it('is symmetric, zero on the diagonal and obeys the triangle inequality', () => {
    const pts = [{ theta: 0, s: 1 }, { theta: 2, s: 5 }, { theta: -1, s: 6.2 }, { theta: 2.8, s: 3.9 }];
    for (const a of pts) {
      expect(geodesic(h, a, a)).toBeCloseTo(0, 9);
      for (const b of pts) {
        expect(geodesic(h, a, b)).toBeCloseTo(geodesic(h, b, a), 6);
        for (const c of pts) expect(geodesic(h, a, c)).toBeLessThanOrEqual(geodesic(h, a, b) + geodesic(h, b, c) + 1e-9);
      }
    }
  });

  it('matches the unrolled-cylinder formula on the cylinder', () => {
    expect(geodesic(h, { theta: 0, s: 1 }, { theta: Math.PI / 2, s: 2 })).toBeCloseTo(Math.hypot(1.5 * Math.PI / 2, 1), 9);
  });

  it('agrees with a brute-force mesh shortest path (cone, mixed, around the outlet)', () => {
    const cases = [
      [{ theta: 0, s: 5 }, { theta: 1.2, s: 6 }],
      [{ theta: 0, s: 2 }, { theta: 2, s: 6 }],
      [{ theta: 0, s: 6.9 }, { theta: Math.PI, s: 6.9 }],
    ] as const;
    for (const [a, b] of cases) {
      const g = geodesic(h, a, b);
      const bf = bruteForce(a, b);
      // mesh paths are slightly longer than the true geodesic; never shorter by more than mesh snap error
      expect(g).toBeLessThanOrEqual(bf * 1.01 + 0.08);
      expect(g).toBeGreaterThanOrEqual(bf * 0.93 - 0.08);
    }
  });
});
