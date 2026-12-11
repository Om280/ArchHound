import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, InstancedMesh } from 'three';
import type { Palette } from './palette';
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

// realistic bulk material: a few mineral tones (physical colours, not UI tokens)
const GRAIN_TONES = ['#9a8f7a', '#7d7466', '#b3a58a', '#5f5a52', '#8c7b62'].map((c) => new Color(c));

export function Particles({ rv, count, pal, real }: { rv: RunView; count: number; pal: Palette; real: boolean }) {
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
    const size = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      size[i] = 0.55 + 1.1 * hash(i, 5) ** 2;
      const th = hash(i, 1) * Math.PI * 2;
      cos[i] = Math.cos(th);
      sin[i] = Math.sin(th);
      q[i] = Math.sqrt(hash(i, 2));
      ph[i] = hash(i, 3);
      tint[i] = 0.75 + 0.35 * hash(i, 4);
    }
    return { rAt, yOfW, N, cos, sin, q, ph, tint, size, ys: rv.cfg.blockages.map((b) => wallY(h, b.at.s)) };
  }, [h, fillY, total, rv.cfg.blockages]);

  const tmp = useMemo(() => new Color(), []);
  // idealised: neutral schematic grains from the theme; realistic: varied mineral tones
  const colorOf = (i: number, jam: number) =>
    (real ? tmp.copy(GRAIN_TONES[Math.floor(hash(i, 6) * GRAIN_TONES.length)]).multiplyScalar(0.8 + 0.3 * P.tint[i]) : tmp.copy(pal.ink500).multiplyScalar(P.tint[i])).lerp(
      pal.red,
      real ? jam * 0.55 : jam,
    );

  useLayoutEffect(() => {
    const m = ref.current!;
    const jams = m.userData.jam as Float32Array | undefined;
    for (let i = 0; i < total; i++) m.setColorAt(i, colorOf(i, jams?.[i] ?? 0));
    m.instanceColor!.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [P, total, pal, real]);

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
    let colorsDirty = false;
    const nA = Math.min(P.ys.length, tr.arch.length);
    // realistic: grains shiver while material moves (feeder / plant vibration)
    const shake = real ? 0.012 * Math.min(1, tr.flow[k]) : 0;
    for (let i = 0; i < count; i++) {
      const u = (P.ph[i] + uBase) % 1; // 0 at the top surface, 1 at the outlet
      let y = P.yOfW[Math.round((1 - u) * P.N)];
      let vis = 1;
      if (by >= 0 && y < by) {
        y -= drop;
        if (y < 0) vis = 0;
      }
      const r = Math.max(0, P.rAt(y) - RAD * 1.4) * P.q[i];
      // particles in a band at a formed arch read as the jammed arch
      let jam = 0;
      for (let a = 0; a < nA; a++) {
        const st = tr.arch[a][k];
        if (st >= 1 && Math.abs(y - P.ys[a]) < 0.2) jam = st === 2 ? 1 : 0.55;
      }
      const o = i * 16;
      const sc = real ? vis * P.size[i] * (1 + 0.35 * jam) : vis;
      const j = shake && !jam ? shake * Math.sin(t * 47 + i) : 0;
      arr[o] = arr[o + 5] = arr[o + 10] = sc;
      arr[o + 12] = r * P.cos[i] + j;
      arr[o + 13] = y + RAD;
      arr[o + 14] = r * P.sin[i] - j;
      const prev = (m.userData.jam as Float32Array | undefined)?.[i] ?? 0;
      if (prev !== jam) {
        m.setColorAt(i, colorOf(i, jam));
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
      const vis = hash(j, 7) < f ? (real ? 0.85 * P.size[i] : 0.85) : 0;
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
      <meshStandardMaterial roughness={real ? 0.95 : 0.85} metalness={0} flatShading />
    </instancedMesh>
  );
}
