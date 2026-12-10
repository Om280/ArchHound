import type { HopperGeom, WallPoint } from './types';

// Wall surface = cylinder (s in [0,H]) + truncated cone (s in [H, H+L]).
// Shortest paths along the wall: the cylinder unrolls to a rectangle, the cone unrolls
// to an annular sector, and mixed paths are minimised over the seam crossing angle.

export const slant = (h: HopperGeom) => Math.hypot(h.Hc, h.R - h.r0);
export const wallLength = (h: HopperGeom) => h.H + slant(h);

export function radiusAt(h: HopperGeom, s: number): number {
  return s <= h.H ? h.R : h.R - ((s - h.H) * (h.R - h.r0)) / slant(h);
}

/** world coordinates, y up, outlet at y=0, top rim at y = Hc + H */
export function toXYZ(h: HopperGeom, p: WallPoint): [number, number, number] {
  const L = slant(h);
  const y = p.s <= h.H ? h.Hc + h.H - p.s : h.Hc - ((p.s - h.H) * h.Hc) / L;
  const r = radiusAt(h, p.s);
  return [r * Math.cos(p.theta), y, r * Math.sin(p.theta)];
}

/** project a world point onto the wall (used for click-picking) */
export function fromXYZ(h: HopperGeom, x: number, y: number, z: number): WallPoint {
  const theta = Math.atan2(z, x);
  const L = slant(h);
  const s = y >= h.Hc ? Math.max(0, h.Hc + h.H - y) : h.H + ((h.Hc - Math.max(0, y)) * L) / h.Hc;
  return { theta: wrap(theta), s: Math.min(s, wallLength(h)) };
}

export function wrap(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

function cylDist(h: HopperGeom, a: WallPoint, b: WallPoint): number {
  return Math.hypot(h.R * wrap(a.theta - b.theta), a.s - b.s);
}

function coneDist(h: HopperGeom, a: WallPoint, b: WallPoint): number {
  const L = slant(h);
  if (h.R - h.r0 < 1e-9) return cylDist(h, a, b); // degenerate cone = cylinder
  const rho0 = (h.R * L) / (h.R - h.r0); // apex to rim along the slant
  const rhoMin = rho0 - L; // apex to outlet edge (the hole)
  const k = h.R / rho0; // unrolled sector angle per radian of theta (<1)
  const r1 = rho0 - (a.s - h.H);
  const r2 = rho0 - (b.s - h.H);
  const dphi = Math.abs(wrap(a.theta - b.theta)) * k; // always < pi since k < 1
  const chord = Math.sqrt(Math.max(0, r1 * r1 + r2 * r2 - 2 * r1 * r2 * Math.cos(dphi)));
  // closest approach of the straight chord to the apex
  let m: number;
  const proj1 = r1 - r2 * Math.cos(dphi); // foot of perpendicular lies inside segment if both > 0
  const proj2 = r2 - r1 * Math.cos(dphi);
  if (chord > 1e-12 && proj1 > 0 && proj2 > 0) m = (r1 * r2 * Math.sin(dphi)) / chord;
  else m = Math.min(r1, r2);
  if (m >= rhoMin - 1e-12) return chord;
  // path would cross the outlet hole: wrap around its rim (taut string)
  const g1 = Math.sqrt(Math.max(0, r1 * r1 - rhoMin * rhoMin));
  const g2 = Math.sqrt(Math.max(0, r2 * r2 - rhoMin * rhoMin));
  const arc = dphi - Math.acos(Math.min(1, rhoMin / r1)) - Math.acos(Math.min(1, rhoMin / r2));
  return g1 + g2 + rhoMin * Math.max(0, arc);
}

/** shortest distance along the wall surface between two wall points, metres */
export function geodesic(h: HopperGeom, a: WallPoint, b: WallPoint): number {
  const aCyl = a.s <= h.H;
  const bCyl = b.s <= h.H;
  if (aCyl && bCyl) return cylDist(h, a, b);
  if (!aCyl && !bCyl) return coneDist(h, a, b);
  const c = aCyl ? a : b;
  const n = aCyl ? b : a;
  const f = (th: number) => {
    const seam = { theta: th, s: h.H };
    return cylDist(h, c, seam) + coneDist(h, seam, n);
  };
  // coarse scan over the seam crossing, then golden-section refine
  const base = c.theta;
  const N = 48;
  let best = 0;
  let bestV = Infinity;
  for (let i = 0; i <= N; i++) {
    const th = base - Math.PI + (2 * Math.PI * i) / N;
    const v = f(th);
    if (v < bestV) {
      bestV = v;
      best = th;
    }
  }
  let lo = best - (2 * Math.PI) / N;
  let hi = best + (2 * Math.PI) / N;
  const gr = 0.6180339887;
  let x1 = hi - gr * (hi - lo);
  let x2 = lo + gr * (hi - lo);
  let f1 = f(x1);
  let f2 = f(x2);
  for (let i = 0; i < 24; i++) {
    if (f1 < f2) {
      hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = f(x1);
    } else {
      lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = f(x2);
    }
  }
  return Math.min(bestV, f1, f2);
}

// Localization grid over the whole wall
export const GRID_T = 48;
export const GRID_S = 28;
export function gridPoint(h: HopperGeom, i: number): WallPoint {
  const ti = i % GRID_T;
  const si = Math.floor(i / GRID_T);
  return { theta: wrap((2 * Math.PI * ti) / GRID_T), s: ((si + 0.5) * wallLength(h)) / GRID_S };
}
