import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import * as THREE from 'three';
import { GRID_S, GRID_T, toXYZ, wallLength } from '../sim/geometry';
import { cssVar, useTheme } from '../theme';
import type { HopperGeom, WallPoint } from '../sim/types';
import { archAt, flowAt, latestBefore, type Rec } from './recording';

// Lightweight glass hopper for the landing page, driven entirely by a recorded run.
// `drive.current.t` is the recording time to show; `sharp` raises the posterior to a power
// (low = spread, 1 = the controller's actual posterior).

export interface Drive {
  rec: Rec;
  t: number;
  sharp: number;
}

// set from the theme tokens in Scene (shared by every hopper on the page; all follow the same theme)
const AMBER = new THREE.Color();
const TEAL = new THREE.Color();
const RED = new THREE.Color();
const IDLE = new THREE.Color();
const RIPPLE_SPEED = 5; // m/s, visual: real flexural waves cross the wall in ~3 ms
const RIPPLES = 8;
const tmp = new THREE.Vector3();

const radiusAtY = (h: HopperGeom, y: number) => (y >= h.Hc ? h.R : h.r0 + ((h.R - h.r0) * Math.max(0, y)) / h.Hc);
const v3 = (h: HopperGeom, p: WallPoint, out = 0) => {
  const [x, y, z] = toXYZ(h, p);
  const k = 1 + out / Math.hypot(x, z);
  return new THREE.Vector3(x * k, y, z * k);
};

function wallGeometry(h: HopperGeom) {
  const L = wallLength(h);
  const nt = 96;
  const ns = 56;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= ns; j++)
    for (let i = 0; i <= nt; i++) {
      const theta = (i / nt) * Math.PI * 2;
      const s = (j / ns) * L;
      pos.push(...toXYZ(h, { theta, s }));
      uv.push(i / nt, s / L);
    }
  for (let j = 0; j < ns; j++)
    for (let i = 0; i < nt; i++) {
      const a = j * (nt + 1) + i;
      idx.push(a, a + nt + 1, a + 1, a + 1, a + nt + 1, a + nt + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const wallVert = /* glsl */ `
varying vec3 vPos; varying vec3 vN; varying vec2 vUv;
void main(){
  vPos = position; vUv = uv;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_Position = projectionMatrix * mv;
}`;

const wallFrag = /* glsl */ `
uniform sampler2D uHeat; uniform float uHeatAmt; uniform float uSharp;
uniform vec4 uRip[${RIPPLES}]; uniform float uRipE[${RIPPLES}];
uniform float uSpeed;
uniform vec3 uGlass; uniform float uGlassA; uniform vec3 uLine; uniform vec3 uTeal; uniform vec3 uAmber;
varying vec3 vPos; varying vec3 vN; varying vec2 vUv;
void main(){
  float f = 1.0 - abs(normalize(vN).z);
  f = pow(f, 2.2);
  vec3 col = uGlass * (0.05 + 0.5*f);
  float a = (0.05 + 0.4*f) * uGlassA; // light paper needs a thinner tint than dark
  // hairline lattice
  vec2 g = abs(fract(vUv * vec2(24.0, 12.0) - 0.5) - 0.5) / fwidth(vUv * vec2(24.0, 12.0));
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  col = mix(col, uLine, line * 0.25); a += line * 0.05;
  // posterior heat map (teal)
  float h = texture2D(uHeat, vec2(vUv.x + 0.5/${GRID_T}.0, vUv.y)).r;
  h = pow(h, uSharp) * uHeatAmt;
  col = mix(col, uTeal, clamp(h,0.0,1.0)*0.9); a += h*0.55;
  // interrogation / clearing ripples (amber)
  for (int i=0;i<${RIPPLES};i++){
    if (uRipE[i] <= 0.0) continue;
    float d = distance(vPos, uRip[i].xyz);
    float r = uRip[i].w * uSpeed;
    float ring = exp(-pow((d - r)/0.14, 2.0)) * exp(-uRip[i].w*1.6) * uRipE[i];
    col = mix(col, uAmber, clamp(ring,0.0,1.0)); a += ring*0.7;
  }
  gl_FragColor = vec4(col, clamp(a,0.0,0.95));
}`;

function Scene({
  drive,
  advance,
  onFrame,
  still,
  version,
}: {
  drive: MutableRefObject<Drive>;
  advance?: (d: Drive, dt: number) => boolean;
  onFrame?: (d: Drive) => void;
  still: boolean;
  version: unknown;
}) {
  const h = drive.current.rec.run.config.hopper;
  const cfg = drive.current.rec.run.config;
  const geo = useMemo(() => wallGeometry(h), [h]);
  const heat = useMemo(() => {
    const tex = new THREE.DataTexture(new Uint8Array(GRID_T * GRID_S), GRID_T, GRID_S, THREE.RedFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: wallVert,
        fragmentShader: wallFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uHeat: { value: heat },
          uHeatAmt: { value: 0 },
          uSharp: { value: 1 },
          uSpeed: { value: RIPPLE_SPEED },
          uRip: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4()) },
          uRipE: { value: new Array(RIPPLES).fill(0) },
          uGlass: { value: new THREE.Color() },
          uGlassA: { value: 1 },
          uLine: { value: new THREE.Color() },
          uTeal: { value: new THREE.Color() },
          uAmber: { value: new THREE.Color() },
        },
      }),
    [heat],
  );
  const rimMat = useMemo(() => new THREE.LineBasicMaterial({ transparent: true, opacity: 0.7 }), []);
  const dotMat = useMemo(() => new THREE.PointsMaterial({ size: 0.045, transparent: true, opacity: 0.8, sizeAttenuation: true, depthWrite: false }), []);
  useEffect(() => () => (geo.dispose(), mat.dispose(), heat.dispose(), rimMat.dispose(), dotMat.dispose()), [geo, mat, heat, rimMat, dotMat]);

  const cannonPos = useMemo(() => cfg.cannons.map((c) => v3(h, c, 0.14)), [cfg, h]);
  const sensorPos = useMemo(() => cfg.sensors.map((s) => v3(h, s.at, 0.06)), [cfg, h]);
  const block = cfg.blockages[0];
  const archY = toXYZ(h, block.at)[1];
  const archPos = useMemo(() => v3(h, block.at, 0.04), [h, block]);
  const rims = useMemo(
    () =>
      [0, h.H, wallLength(h)].map((s) => {
        const pts = Array.from({ length: 97 }, (_, i) => new THREE.Vector3(...toXYZ(h, { theta: (i / 96) * Math.PI * 2, s })));
        return new THREE.BufferGeometry().setFromPoints(pts);
      }),
    [h],
  );

  const cannons = useRef<THREE.Mesh[]>([]);
  const sensors = useRef<THREE.Mesh[]>([]);
  const arch = useRef<THREE.Mesh>(null);
  const archDot = useRef<THREE.Mesh>(null);
  const est = useRef<THREE.Mesh>(null);
  const group = useRef<THREE.Group>(null);

  // granular fill
  const N = 1400;
  const yTop = h.Hc + h.H * 0.55;
  const parts = useMemo(() => {
    const st = { y: new Float32Array(N), a: new Float32Array(N), f: new Float32Array(N), v: new Float32Array(N) };
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    return { st, geom };
  }, []);
  const reset = () => {
    const { st } = parts;
    for (let i = 0; i < N; i++) {
      st.y[i] = 0.05 + Math.random() * (yTop - 0.05);
      st.a[i] = Math.random() * Math.PI * 2;
      st.f[i] = Math.sqrt(Math.random()) * 0.9;
      st.v[i] = 0;
    }
  };
  useMemo(reset, [parts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => parts.geom.dispose(), [parts]);

  const lastRec = useRef<Rec | null>(null);
  const lastEst = useRef<unknown>(null);
  const { invalidate } = useThree();
  const theme = useTheme();

  // Theme: tokens resolved on every toggle. Shader uniforms take the raw sRGB numbers (no colour management in the custom shader).
  useLayoutEffect(() => {
    const dark = theme === 'dark';
    const amber = cssVar(dark ? '--amber-400' : '--amber-500');
    AMBER.set(amber);
    TEAL.set(cssVar('--teal-400'));
    RED.set(cssVar('--red-400'));
    IDLE.set(cssVar('--ink-500'));
    rimMat.color.set(cssVar('--ink-500'));
    dotMat.color.set(cssVar('--ink-300'));
    for (const m of [arch.current, archDot.current]) (m?.material as THREE.MeshBasicMaterial | undefined)?.color.copy(RED);
    (est.current?.material as THREE.MeshBasicMaterial | undefined)?.color.copy(TEAL);
    const u = mat.uniforms;
    const raw = (c: THREE.Color, v: string) => c.setStyle(v, THREE.LinearSRGBColorSpace);
    raw(u.uGlass.value, cssVar('--ink-300'));
    u.uGlassA.value = dark ? 1 : 0.4;
    raw(u.uLine.value, cssVar('--ink-500'));
    raw(u.uTeal.value, cssVar('--teal-400'));
    raw(u.uAmber.value, amber);
    invalidate();
  }, [theme, mat, rimMat, dotMat, invalidate]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const d = drive.current;
    if (advance && advance(d, dt)) reset();
    const { rec, t } = d;
    if (lastRec.current !== rec) {
      lastRec.current = rec;
      lastEst.current = null;
    }
    if (group.current && !still) group.current.rotation.y += dt * 0.06;

    // ripples: the most recent fire events, aged by recording time
    const u = mat.uniforms;
    const rip = u.uRip.value as THREE.Vector4[];
    const ripE = u.uRipE.value as number[];
    ripE.fill(0);
    let k = 0;
    for (let i = rec.fires.length - 1; i >= 0 && k < RIPPLES; i--) {
      const f = rec.fires[i];
      const age = t - f.t;
      if (age < 0) continue;
      if (age > 1.6) break;
      const p = cannonPos[f.cannon];
      rip[k].set(p.x, p.y, p.z, age);
      ripE[k] = f.purpose === 'clear' ? 1.6 : f.purpose === 'interrogate' ? 0.55 : 0.4;
      k++;
    }

    // cannons flash on fire, sensors blink when a ring passes them
    cannons.current.forEach((m, ci) => {
      const last = latestBefore(
        rec.fires.filter((f) => f.cannon === ci),
        t,
      );
      const age = last ? t - last.t : 9;
      const big = last?.purpose === 'clear';
      const glow = Math.max(0, 1 - age / (big ? 0.9 : 0.25)) * (big ? 1 : 0.7);
      (m.material as THREE.MeshBasicMaterial).color.copy(IDLE).lerp(AMBER, glow);
      m.scale.setScalar(1 + glow * (big ? 0.8 : 0.3));
    });
    sensors.current.forEach((m, si) => {
      let b = 0;
      for (let i = 0; i < k; i++) {
        const r = rip[i].w * RIPPLE_SPEED;
        const dd = sensorPos[si].distanceTo(tmp.set(rip[i].x, rip[i].y, rip[i].z));
        b = Math.max(b, Math.exp(-(((dd - r) / 0.25) ** 2)) * Math.min(1, ripE[i] * 2));
      }
      (m.material as THREE.MeshBasicMaterial).color.copy(IDLE).lerp(AMBER, Math.min(1, b));
      m.scale.setScalar(1 + b * 0.8);
    });

    // posterior heat map from the latest estimate
    const e = latestBefore(rec.estimates, t);
    const recovered = Number.isFinite(rec.recovered) && t >= rec.recovered;
    if (e && e !== lastEst.current) {
      lastEst.current = e;
      const mx = Math.max(...e.map) || 1;
      const data = heat.image.data as Uint8Array;
      for (let i = 0; i < e.map.length; i++) data[i] = Math.round((255 * e.map[i]) / mx);
      heat.needsUpdate = true;
    }
    const heatTarget = e && !recovered ? Math.min(1, (t - e.t) / 0.15) : 0;
    u.uHeatAmt.value += (heatTarget - u.uHeatAmt.value) * Math.min(1, dt * 6);
    if (still) u.uHeatAmt.value = heatTarget;
    u.uSharp.value = d.sharp;
    if (est.current) {
      est.current.visible = !!e && heatTarget > 0.2;
      if (e) {
        const p = v3(h, e.point, 0.05);
        est.current.position.copy(p);
        est.current.lookAt(p.x * 2, p.y, p.z * 2);
      }
    }

    // the true arch (red): formed, partial, broken
    const st = archAt(rec, t);
    const archA = st === 2 ? 1 : st === 1 ? 0.5 : 0;
    if (arch.current) {
      const m = arch.current.material as THREE.MeshBasicMaterial;
      m.opacity += (archA * 0.22 - m.opacity) * (still ? 1 : Math.min(1, dt * 8));
      arch.current.visible = m.opacity > 0.01;
    }
    if (archDot.current) archDot.current.visible = archA > 0;

    // granular flow
    const flow = flowAt(rec, t);
    const { st: P, geom } = parts;
    const pos = geom.attributes.position.array as Float32Array;
    for (let i = 0; i < N; i++) {
      let y = P.y[i];
      if (!still) {
        const jammed = (st === 2 && y > archY - 0.08) || (st === 1 && y > archY - 0.08 && Math.random() > 0.3);
        const target = y < archY ? 1.4 : jammed ? 0 : 0.25 + 1.1 * flow;
        P.v[i] += (target - P.v[i]) * Math.min(1, dt * (y < 0 ? 2 : 6));
        if (y < 0) P.v[i] += dt * 6; // free fall below the outlet
        y -= P.v[i] * dt;
        if (y < -2.2) {
          y = yTop - Math.random() * 0.15;
          P.f[i] = Math.sqrt(Math.random()) * 0.9;
          P.v[i] = 0;
        }
        P.y[i] = y;
      }
      const rr = (y < 0 ? h.r0 * 0.6 : radiusAtY(h, y)) * P.f[i];
      pos[i * 3] = rr * Math.cos(P.a[i]);
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = rr * Math.sin(P.a[i]);
    }
    geom.attributes.position.needsUpdate = true;
    onFrame?.(d);
  });
  useEffect(() => void invalidate(), [version, invalidate]);

  return (
    <group ref={group} position={[0, -3.4, 0]}>
      <mesh geometry={geo} material={mat} renderOrder={2} />
      {rims.map((g, i) => (
        <lineLoop key={i} geometry={g} material={rimMat} />
      ))}
      <points geometry={parts.geom} material={dotMat} />
      {cannonPos.map((p, i) => (
        <mesh key={i} position={p} ref={(m) => void (m && (cannons.current[i] = m))} onUpdate={(m) => m.lookAt(p.x * 2, p.y, p.z * 2)}>
          <boxGeometry args={[0.2, 0.2, 0.26]} />
          <meshBasicMaterial color={IDLE} />
        </mesh>
      ))}
      {sensorPos.map((p, i) => (
        <mesh key={i} position={p} ref={(m) => void (m && (sensors.current[i] = m))}>
          <sphereGeometry args={[0.075, 12, 8]} />
          <meshBasicMaterial color={IDLE} />
        </mesh>
      ))}
      <mesh ref={arch} position={[0, archY, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <circleGeometry args={[radiusAtY(h, archY) * 0.97, 48]} />
        <meshBasicMaterial color={RED} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh ref={archDot} position={archPos}>
        <sphereGeometry args={[0.07, 12, 8]} />
        <meshBasicMaterial color={RED} />
      </mesh>
      <mesh ref={est} renderOrder={3}>
        <torusGeometry args={[0.2, 0.018, 8, 40]} />
        <meshBasicMaterial color={TEAL} transparent opacity={0.95} depthTest={false} />
      </mesh>
    </group>
  );
}

/** The canvas pauses itself when scrolled off-screen or when the tab is hidden. */
export function Hopper({
  drive,
  advance,
  onFrame,
  still = false,
  version,
  className,
  label,
}: {
  version?: unknown;
  drive: MutableRefObject<Drive>;
  advance?: (d: Drive, dt: number) => boolean;
  onFrame?: (d: Drive) => void;
  still?: boolean;
  className?: string;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const visible = useVisible(host);
  return (
    <div ref={host} className={className} role="img" aria-label={label}>
      <Canvas
        frameloop={still ? 'demand' : visible ? 'always' : 'never'}
        dpr={[1, 1.75]}
        camera={{ position: [10.5, 4.6, 12.2], fov: 30, near: 0.1, far: 80 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onCreated={({ camera }) => camera.lookAt(0, -0.3, 0)}
      >
        <Scene drive={drive} advance={still ? undefined : advance} onFrame={onFrame} still={still} version={version} />
      </Canvas>
    </div>
  );
}

function useVisible(ref: RefObject<HTMLElement | null>) {
  const [inView, setInView] = useState(true);
  const [shown, setShown] = useState(!document.hidden);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: '100px' });
    io.observe(el);
    const vis = () => setShown(!document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => (io.disconnect(), document.removeEventListener('visibilitychange', vis));
  }, [ref]);
  return inView && shown;
}
