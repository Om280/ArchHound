import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, InstancedMesh } from 'three';
import { clock } from './clock';
import { stepAt, wallY, type RunView } from './runData';

// Bulk material, visual only. Positions are a pure function of playback time:
// plug flow driven by the integral of the simulated discharge, so pause/scrub/step are exact.
const K = 1 / 26; // pile turnovers per (nominal-flow * second)
const DRAIN = 2.2; // m/s the material under a full arch falls away
const STREAM = 320;
const RAD = 0.07;

const hash = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function Particles({ rv, count }: { rv: RunView; count: number }) {
  const ref = useRef<InstancedMesh>(null);
  const h = rv.cfg.hopper;
  const fillY = rv.cfg.fill * (h.Hc + h.H);
  const total = count + STREAM;

  const P = useMemo(() => {
    const rAt = (y: number) => (y >= h.Hc ? h.R : h.r0 + ((h.R - h.r0) * Math.max(0, y)) / h.Hc);
    // invert cumulative volume below height y -> y, so material speeds up in the cone (mass conservation)
    const N = 256;
    const vol = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) {
      const y = (i / N) * fillY;
      vol[i] = vol[i - 1] + rAt(y) ** 2 * (fillY / N);
    }
    const yOfW = new Float32Array(N + 1);
    for (let j = 0, i = 0; j <= N; j++) {
      const target = (j / N) * vol[N];
      while (i < N && vol[i + 1] < target) i++;
      const f = vol[i + 1] > vol[i] ? (target - vol[i]) / (vol[i + 1] - vol[i]) : 0;
      yOfW[j] = ((i + Math.min(1, f)) / N) * fillY;
    }
    const cos = new Float32Array(total);
    const sin = new Float32Array(total);
    const q = new Float32Array(total);
    const ph = new Float32Array(total);
    const tint = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const th = hash(i, 1) * Math.PI * 2;
      cos[i] = Math.cos(th);
      sin[i] = Math.sin(th);
      q[i] = Math.sqrt(hash(i, 2));
      ph[i] = hash(i, 3);
      tint[i] = 0.75 + 0.35 * hash(i, 4);
    }
    return { rAt, yOfW, N, cos, sin, q, ph, tint, ys: rv.cfg.blockages.map((b) => wallY(h, b.at.s)) };
  }, [h, fillY, total, rv.cfg.blockages]);

  const base = useMemo(() => new Color('#8b8577'), []);
  const red = useMemo(() => new Color('#ff5d5d'), []);
  const tmp = useMemo(() => new Color(), []);

  useLayoutEffect(() => {
    const m = ref.current!;
    for (let i = 0; i < total; i++) m.setColorAt(i, tmp.copy(base).multiplyScalar(P.tint[i]));
    m.instanceColor!.needsUpdate = true;
  }, [P, total, base, tmp]);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const t = clock.t;
    const tr = rv.run.trace!;
    const k = stepAt(rv, t);
    const Q = rv.flowQ[k] + (t - k * tr.dt) * tr.flow[k];
    const uBase = Q * K;
    const by = rv.blockY[k];
    const drop = by >= 0 ? (t - rv.blockSince[k]) * DRAIN : 0;
    const arr = m.instanceMatrix.array as Float32Array;
    const archState = tr.arch.map((a) => a[k]);
    let colorsDirty = false;
    for (let i = 0; i < count; i++) {
      const u = (P.ph[i] + uBase) % 1; // 0 at the top surface, 1 at the outlet
      let y = P.yOfW[Math.round((1 - u) * P.N)];
      let vis = 1;
      if (by >= 0 && y < by) {
        y -= drop;
        if (y < 0) vis = 0;
      }
      const r = Math.max(0, P.rAt(y) - RAD * 1.4) * P.q[i];
      const o = i * 16;
      arr[o] = arr[o + 5] = arr[o + 10] = vis;
      arr[o + 12] = r * P.cos[i];
      arr[o + 13] = y + RAD;
      arr[o + 14] = r * P.sin[i];
      // particles in a band at a formed arch read as the jammed arch
      let jam = 0;
      for (let a = 0; a < P.ys.length; a++) if (archState[a] >= 1 && Math.abs(y - P.ys[a]) < 0.2) jam = archState[a] === 2 ? 1 : 0.55;
      const prev = (m.userData.jam as Float32Array | undefined)?.[i] ?? 0;
      if (prev !== jam) {
        m.setColorAt(i, tmp.copy(base).multiplyScalar(P.tint[i]).lerp(red, jam));
        ((m.userData.jam ??= new Float32Array(total)) as Float32Array)[i] = jam;
        colorsDirty = true;
      }
    }
    // discharge stream below the outlet: density follows the true flow
    const f = tr.flow[k];
    for (let j = 0; j < STREAM; j++) {
      const i = count + j;
      const tau = ((P.ph[i] + t * 1.1) % 1) * 0.68;
      const o = i * 16;
      const vis = hash(j, 7) < f ? 0.85 : 0;
      const spread = h.r0 * 0.7 * P.q[i] * (1 + tau * 0.6);
      arr[o] = arr[o + 5] = arr[o + 10] = vis;
      arr[o + 12] = spread * P.cos[i];
      arr[o + 13] = -4.9 * tau * tau - 0.05;
      arr[o + 14] = spread * P.sin[i];
    }
    m.instanceMatrix.needsUpdate = true;
    if (colorsDirty) m.instanceColor!.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, total]} frustumCulled={false}>
      <icosahedronGeometry args={[RAD, 0]} />
      <meshStandardMaterial roughness={0.85} metalness={0} flatShading />
    </instancedMesh>
  );
}
