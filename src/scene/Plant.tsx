import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { toXYZ } from '../sim/geometry';
import type { HopperGeom, WallPoint } from '../sim/types';
import { clock } from './clock';
import type { Palette } from './palette';
import { lastAt, stepAt, VIS_SPEED, WAVE_MAX_AGE, wallY, type RunView } from './runData';
import { wallGeometry } from './wallMaterial';

// Realistic mode: a photoreal plant built from local geometry and procedural textures only (no network assets).
// Colours here are physical surface colours (painted steel, gauges, dust), not UI tokens.
const PAINT = { tank: '#56616c', valve: '#2f3338', gauge: '#ece9e1', needle: '#c0392b', sensor: '#b9bec4', cable: '#1d1f22', dust: '#b3a78f' };

export const wallNormal = (h: HopperGeom, p: WallPoint) => {
  const dr = p.s <= h.H ? 0 : (h.R - h.r0) / h.Hc;
  return new Vector3(Math.cos(p.theta), -dr, Math.sin(p.theta)).normalize();
};
export const orient = (n: Vector3) => new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n);

let brushed: CanvasTexture | null = null;
/** brushed, lightly weathered steel: circumferential streaks plus a few stains (used as colour and roughness map) */
function brushedSteel() {
  if (brushed) return brushed;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(170,170,170)';
  g.fillRect(0, 0, 256, 256);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1400; i++) {
    const v = 120 + rnd() * 110;
    g.fillStyle = `rgba(${v},${v},${v},${0.08 + rnd() * 0.18})`;
    g.fillRect(rnd() * 256 - 40, rnd() * 256, 30 + rnd() * 140, 1);
  }
  for (let i = 0; i < 14; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 8 + rnd() * 36;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(96,84,70,${0.12 + rnd() * 0.14})`);
    gr.addColorStop(1, 'rgba(96,84,70,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  brushed = new CanvasTexture(c);
  brushed.colorSpace = SRGBColorSpace;
  brushed.wrapS = brushed.wrapT = RepeatWrapping;
  brushed.repeat.set(6, 3);
  brushed.anisotropy = 4;
  return brushed;
}

/** steel with an optional camera-facing cutaway, so the material inside stays visible from any orbit angle */
function steel(cut: { y0: number; y1: number } | null, tint = '#aab0b7', rough = 0.48) {
  const tex = brushedSteel();
  const m = new MeshPhysicalMaterial({ color: tint, map: tex, roughnessMap: tex, roughness: rough, metalness: 0.88, clearcoat: 0.15, clearcoatRoughness: 0.6, side: DoubleSide });
  if (cut) {
    m.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms) => {
      sh.uniforms.uCut = { value: new Vector3(0.8, cut.y0, cut.y1) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCutW;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvec4 cutP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ncutP = instanceMatrix * cutP;\n#endif\nvCutW = (modelMatrix * cutP).xyz;',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCutW;\nuniform vec3 uCut;')
        .replace(
          'void main() {',
          'void main() {\nif (dot(normalize(vCutW.xz), normalize(cameraPosition.xz)) > uCut.x && vCutW.y > uCut.y && vCutW.y < uCut.z) discard;',
        );
    };
    m.customProgramCacheKey = () => 'steel-cut';
  }
  return m;
}

function Bolts({ rings, mat }: { rings: { y: number; r: number; n: number }[]; mat: MeshPhysicalMaterial }) {
  const ref = useRef<InstancedMesh>(null);
  const total = rings.reduce((a, b) => a + b.n, 0);
  useLayoutEffect(() => {
    const m = ref.current!;
    const M = new Matrix4();
    let i = 0;
    for (const r of rings)
      for (let k = 0; k < r.n; k++) {
        const a = (k / r.n) * Math.PI * 2;
        m.setMatrixAt(i++, M.makeTranslation(Math.cos(a) * r.r, r.y, Math.sin(a) * r.r));
      }
    m.instanceMatrix.needsUpdate = true;
  }, [rings]);
  return (
    <instancedMesh ref={ref} args={[undefined, mat, total]} castShadow>
      <cylinderGeometry args={[0.028, 0.028, 0.1, 6]} />
    </instancedMesh>
  );
}

/** vessel, flanges, weld seams, stiffeners, legs, load cell and collection bin */
export function Vessel({ h, shadows, pal }: { h: HopperGeom; shadows: boolean; pal: Palette }) {
  const top = h.Hc + h.H;
  const mats = useMemo(() => {
    const cut = steel({ y0: h.Hc * 0.3, y1: top + 0.5 });
    return { cut, solid: steel(null, '#9aa0a7', 0.55), dark: steel(null, '#5e646b', 0.6) };
  }, [h.Hc, top]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const shell = useMemo(() => wallGeometry(h), [h]);
  useEffect(() => () => shell.dispose(), [shell]);
  const legR = h.R + 0.22;
  const legLen = h.Hc + 2.56 + 0.6;
  const rings = useMemo(
    () => [
      { y: h.Hc + 0.06, r: h.R + 0.1, n: 36 },
      { y: -0.02, r: h.r0 + 0.1, n: 12 },
      { y: top + 0.04, r: h.R + 0.08, n: 36 },
    ],
    [h, top],
  );
  return (
    <group>
      {/* shell sits just inside the overlay wall so the wave / estimate overlay stays on top */}
      <mesh geometry={shell} material={mats.cut} scale={[0.992, 1, 0.992]} castShadow={shadows} />
      {/* flanges (cylinder/cone seam, top rim, outlet) */}
      {[
        [h.Hc + 0.03, h.R + 0.16, 0.1],
        [top + 0.02, h.R + 0.13, 0.06],
        [-0.04, h.r0 + 0.16, 0.08],
      ].map(([y, r, t], i) => (
        <group key={i} position={[0, y, 0]}>
          <mesh material={mats.cut} castShadow={shadows}>
            <cylinderGeometry args={[r, r, t, 72, 1, true]} />
          </mesh>
          {[t / 2, -t / 2].map((dy) => (
            <mesh key={dy} position={[0, dy, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.cut}>
              <ringGeometry args={[r - 0.17, r, 72]} />
            </mesh>
          ))}
        </group>
      ))}
      <Bolts rings={rings} mat={mats.cut} />
      {/* weld seams: thin beads every metre of the cylinder and two on the cone */}
      {[...Array.from({ length: Math.max(0, Math.floor(h.H) - 0) }, (_, i) => [h.Hc + 1 + i, h.R]), [h.Hc * 0.5, (h.R + h.r0) / 2]].map(([y, r], i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.cut}>
          <torusGeometry args={[r * 0.995, 0.014, 6, 96]} />
        </mesh>
      ))}
      {/* vertical stiffener ribs on the cylinder */}
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        return (
          <mesh key={i} position={[Math.cos(a) * (h.R + 0.05), h.Hc + h.H / 2, Math.sin(a) * (h.R + 0.05)]} rotation={[0, -a, 0]} material={mats.cut} castShadow={shadows}>
            <boxGeometry args={[0.1, h.H - 0.1, 0.035]} />
          </mesh>
        );
      })}
      {/* support legs with a ring beam and cross bracing */}
      {[0, 1, 2, 3].map((i) => {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const b = a + Math.PI / 2;
        const p = new Vector3(Math.cos(a) * legR, 0, Math.sin(a) * legR);
        const q = new Vector3(Math.cos(b) * legR, 0, Math.sin(b) * legR);
        const mid = p.clone().add(q).multiplyScalar(0.5);
        const span = p.distanceTo(q);
        const yaw = -Math.atan2(q.z - p.z, q.x - p.x);
        return (
          <group key={i}>
            <mesh position={[p.x, h.Hc + 0.3 - legLen / 2, p.z]} material={mats.solid} castShadow={shadows}>
              <boxGeometry args={[0.16, legLen, 0.16]} />
            </mesh>
            <mesh position={[p.x, -2.53, p.z]} material={mats.dark}>
              <boxGeometry args={[0.36, 0.06, 0.36]} />
            </mesh>
            <mesh position={[mid.x, h.Hc + 0.12, mid.z]} rotation={[0, yaw, 0]} material={mats.solid} castShadow={shadows}>
              <boxGeometry args={[span, 0.14, 0.1]} />
            </mesh>
            <mesh position={[mid.x, -1.2, mid.z]} rotation={[0, yaw, Math.atan2(2.2, span)]} material={mats.solid}>
              <boxGeometry args={[Math.hypot(span, 2.2), 0.06, 0.05]} />
            </mesh>
            <mesh position={[mid.x, -1.2, mid.z]} rotation={[0, yaw, -Math.atan2(2.2, span)]} material={mats.solid}>
              <boxGeometry args={[Math.hypot(span, 2.2), 0.06, 0.05]} />
            </mesh>
          </group>
        );
      })}
      {/* load-cell plate (four cells) and the collection bin it weighs */}
      <mesh position={[0, -2.5, 0]} material={mats.dark} castShadow={shadows}>
        <boxGeometry args={[1.9, 0.08, 1.9]} />
      </mesh>
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <mesh key={`${x}${z}`} position={[x * 0.75, -2.42, z * 0.75]} material={mats.solid}>
            <cylinderGeometry args={[0.09, 0.09, 0.08, 12]} />
          </mesh>
        )),
      )}
      <mesh position={[0, -2.07, 0]} material={mats.solid} castShadow={shadows}>
        <cylinderGeometry args={[0.85, 0.78, 0.66, 48, 1, true]} />
      </mesh>
      <mesh position={[0, -2.37, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.dark}>
        <circleGeometry args={[0.78, 40]} />
      </mesh>
      {/* shadow-only floor: the backdrop stays the theme's scene colour, with no visible floor edge */}
      <mesh position={[0, -2.565, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial opacity={pal.light ? 0.18 : 0.4} />
      </mesh>
      {shadows && <ContactShadows position={[0, -2.555, 0]} scale={14} blur={2.4} far={7} opacity={pal.light ? 0.45 : 0.7} resolution={256} frames={1} />}
    </group>
  );
}

/** studio lighting built from Lightformers rendered once into a small cube map (nothing downloaded) */
export function StudioEnv({ pal }: { pal: Palette }) {
  return (
    <Environment resolution={64} frames={3} environmentIntensity={pal.light ? 1.7 : 0.8}>
      <Lightformer form="rect" intensity={3} position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[-12, 3, 4]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
      <Lightformer form="rect" intensity={1.2} position={[12, 2, -4]} rotation-y={-Math.PI / 2} scale={[10, 3, 1]} />
      <Lightformer form="ring" intensity={2} color="#ffe6c4" position={[6, 6, 10]} scale={4} />
      <Lightformer form="rect" intensity={0.4} position={[0, -6, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
    </Environment>
  );
}

/** shadow map rendered once per scene change: the plant is static, so per-frame shadow passes are wasted */
export function ShadowOnce({ dep }: { dep: unknown }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    const id = requestAnimationFrame(() => (gl.shadowMap.needsUpdate = true));
    return () => cancelAnimationFrame(id);
  }, [gl, dep]);
  return null;
}

/** air-cannon units: tank, valve body, pipe to the wall nozzle, pressure gauge; dust puff and shock flash on firing */
export function AirCannons({ rv, pal, shadows }: { rv: RunView; pal: Palette; shadows: boolean }) {
  const h = rv.cfg.hopper;
  const units = useMemo(
    () =>
      rv.cfg.cannons.map((c) => {
        const n = wallNormal(h, c);
        return { n, p: new Vector3(...toXYZ(h, c)), q: orient(n) };
      }),
    [rv.cfg.cannons, h],
  );
  const mats = useMemo(
    () => ({
      tank: new MeshStandardMaterial({ color: PAINT.tank, metalness: 0.35, roughness: 0.45 }),
      valve: new MeshStandardMaterial({ color: PAINT.valve, metalness: 0.6, roughness: 0.4 }),
      pipe: steel(null, '#b4b9bf', 0.35),
      face: new MeshStandardMaterial({ color: PAINT.gauge, roughness: 0.3 }),
      needle: new MeshBasicMaterial({ color: PAINT.needle }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const groups = useRef<(Group | null)[]>([]);
  const puffs = useRef<(Mesh | null)[]>([]);
  const flashes = useRef<(Mesh | null)[]>([]);
  const needles = useRef<(Group | null)[]>([]);
  useFrame(() => {
    const t = clock.t;
    units.forEach((u, k) => {
      const g = groups.current[k];
      const pf = puffs.current[k];
      const fl = flashes.current[k];
      if (!g || !pf || !fl) return;
      const list = rv.firesBy[k] ?? [];
      const i = lastAt(list, t);
      let age = 99;
      let big = false;
      if (i >= 0) {
        age = t - list[i].t;
        big = list[i].purpose === 'clear';
      }
      // small kick of the unit, puff of dust and air into the vessel, brief shock flash at the nozzle
      const kick = big ? Math.exp(-age / 0.08) * 0.03 * Math.sin(age * 90) : 0;
      g.position.copy(u.p).addScaledVector(u.n, kick);
      const puffLife = big ? 1.1 : 0.35;
      const pa = age < puffLife ? age / puffLife : 1;
      pf.visible = pa < 1;
      if (pf.visible) {
        pf.scale.setScalar((big ? 0.9 : 0.3) * (0.25 + Math.sqrt(pa)));
        (pf.material as MeshBasicMaterial).opacity = (1 - pa) * (big ? 0.55 : 0.3);
      }
      const fa = age / (big ? 0.07 : 0.03);
      fl.visible = fa < 1;
      if (fl.visible) fl.scale.setScalar((big ? 0.32 : 0.12) * (1 + fa));
      // gauge needle: drops on a shot, recovers as the tank recharges
      const nd = needles.current[k];
      if (nd) nd.rotation.z = -0.9 + (big ? Math.min(1, age / 4) : 1) * 1.6;
    });
  });
  const puffColor = useMemo(() => new Color(PAINT.dust), []);
  return (
    <>
      {units.map((u, k) => (
        <group key={k}>
          <group ref={(g) => void (groups.current[k] = g)} position={u.p} quaternion={u.q}>
            {/* local +z points out of the wall */}
            <mesh position={[0, 0, 0.03]} rotation={[Math.PI / 2, 0, 0]} material={mats.valve}>
              <cylinderGeometry args={[0.15, 0.15, 0.05, 20]} />
            </mesh>
            <mesh position={[0, 0, 0.3]} rotation={[Math.PI / 2, 0, 0]} material={mats.pipe} castShadow={shadows}>
              <cylinderGeometry args={[0.065, 0.065, 0.5, 16]} />
            </mesh>
            <mesh position={[0, 0, 0.6]} material={mats.valve} castShadow={shadows}>
              <boxGeometry args={[0.26, 0.24, 0.2]} />
            </mesh>
            <mesh position={[0, 0.17, 0.6]} material={mats.valve}>
              <boxGeometry args={[0.1, 0.1, 0.1]} />
            </mesh>
            <mesh position={[0, 0, 0.98]} material={mats.tank} castShadow={shadows}>
              <capsuleGeometry args={[0.28, 0.6, 6, 20]} />
            </mesh>
            <group position={[0.12, 0.28, 1.26]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.valve}>
                <cylinderGeometry args={[0.075, 0.075, 0.04, 20]} />
              </mesh>
              <mesh position={[0, 0, 0.021]} material={mats.face}>
                <circleGeometry args={[0.062, 20]} />
              </mesh>
              <group ref={(g) => void (needles.current[k] = g)} position={[0, 0, 0.024]}>
                <mesh position={[0, 0.025, 0]} material={mats.needle}>
                  <planeGeometry args={[0.008, 0.05]} />
                </mesh>
              </group>
            </group>
          </group>
          <mesh ref={(m) => void (puffs.current[k] = m)} position={u.p.clone().addScaledVector(u.n, -0.3)} visible={false}>
            <sphereGeometry args={[1, 16, 12]} />
            <meshBasicMaterial color={puffColor} transparent depthWrite={false} />
          </mesh>
          <mesh ref={(m) => void (flashes.current[k] = m)} position={u.p.clone().addScaledVector(u.n, -0.06)} visible={false}>
            <sphereGeometry args={[1, 12, 8]} />
            <meshBasicMaterial color={pal.light ? pal.amber : new Color(3, 2.4, 1.2)} toneMapped={false} transparent opacity={0.9} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** accelerometers with a cable stub; the LED shows arriving wave energy */
export function Accelerometers({ rv, pal }: { rv: RunView; pal: Palette }) {
  const h = rv.cfg.hopper;
  const units = useMemo(
    () =>
      rv.cfg.sensors.map((s) => {
        const n = wallNormal(h, s.at);
        return { p: new Vector3(...toXYZ(h, s.at)).addScaledVector(n, 0.01), q: orient(n), alive: s.alive };
      }),
    [rv.cfg.sensors, h],
  );
  const mats = useMemo(
    () => ({ body: new MeshStandardMaterial({ color: PAINT.sensor, metalness: 0.85, roughness: 0.3 }), cable: new MeshStandardMaterial({ color: PAINT.cable, roughness: 0.7 }) }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const leds = useRef<(MeshBasicMaterial | null)[]>([]);
  useFrame(() => {
    const t = clock.t;
    const last = lastAt(rv.fires, t);
    units.forEach((u, m) => {
      const mat = leds.current[m];
      if (!mat) return;
      if (!u.alive) return void mat.color.copy(pal.red);
      let I = 0;
      for (let i = last; i >= 0; i--) {
        const f = rv.fires[i];
        const age = t - f.t;
        if (age > WAVE_MAX_AGE) break;
        const arr = (rv.sensorDist[f.cannon]?.[m] ?? 99) / VIS_SPEED;
        I = Math.max(I, Math.exp(-(((age - arr) / 0.05) ** 2)) * (0.4 + f.energy));
      }
      mat.color.setRGB(0.05 + 2.4 * I, 0.18 + 1.6 * I, 0.08 + 0.4 * I);
    });
  });
  return (
    <>
      {units.map((u, m) => (
        <group key={m} position={u.p} quaternion={u.q}>
          <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]} material={mats.body}>
            <cylinderGeometry args={[0.075, 0.075, 0.024, 6]} />
          </mesh>
          <mesh position={[0, 0, 0.07]} rotation={[Math.PI / 2, 0, 0]} material={mats.body}>
            <cylinderGeometry args={[0.05, 0.05, 0.1, 18]} />
          </mesh>
          <mesh position={[0, 0.07, 0.07]} material={mats.body}>
            <cylinderGeometry args={[0.022, 0.022, 0.05, 10]} />
          </mesh>
          <mesh position={[0, 0.27, 0.06]} rotation={[-0.12, 0, 0]} material={mats.cable}>
            <cylinderGeometry args={[0.012, 0.012, 0.36, 8]} />
          </mesh>
          <mesh position={[0, 0, 0.121]}>
            <circleGeometry args={[0.022, 12]} />
            <meshBasicMaterial ref={(x) => void (leds.current[m] = x)} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

const DUST_N = 260;
const dustVert = /* glsl */ `
attribute vec4 aSeed;
uniform float uT, uFlow, uBreak, uArchY, uArchR, uR0, uScale;
varying float vA;
#define TAU 6.28318530718
void main() {
  vec3 p; float a; float size;
  if (aSeed.x < 0.5) {
    // haze around the falling stream, below the outlet and into the bin
    float life = fract(aSeed.y + uT * 0.22);
    float ang = aSeed.z * TAU + life * 0.8;
    float r = (uR0 * 0.6 + life * 0.9) * (0.4 + aSeed.w);
    p = vec3(cos(ang) * r, -2.3 + aSeed.w * 1.6 + life * 1.1, sin(ang) * r);
    a = uFlow * sin(life * 3.14159) * 0.12;
    size = 0.35 + aSeed.w * 0.45;
  } else {
    // cloud that rises inside the vessel when an arch lets go
    float life = fract(aSeed.y + uT * 0.3);
    float ang = aSeed.z * TAU + life;
    float r = uArchR * (0.15 + 0.75 * aSeed.w);
    p = vec3(cos(ang) * r, uArchY + life * 2.6 - 0.2, sin(ang) * r);
    a = uBreak * sin(life * 3.14159) * 0.4;
    size = 0.7 + aSeed.w * 0.9;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = a;
  gl_PointSize = size * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const dustFrag = /* glsl */ `
uniform vec3 uCol;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = vA * smoothstep(0.5, 0.0, d);
  if (a < 0.004) discard;
  gl_FragColor = vec4(uCol, a);
}`;

/** dust haze: follows the simulated discharge and rises where an arch breaks */
export function Dust({ rv, pal }: { rv: RunView; pal: Palette }) {
  const h = rv.cfg.hopper;
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const seed = new Float32Array(DUST_N * 4);
    let s = 11;
    for (let i = 0; i < seed.length; i++) seed[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(DUST_N * 3), 3));
    g.setAttribute('aSeed', new Float32BufferAttribute(seed, 4));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: dustVert,
        fragmentShader: dustFrag,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uT: { value: 0 },
          uFlow: { value: 0 },
          uBreak: { value: 0 },
          uArchY: { value: 0 },
          uArchR: { value: 1 },
          uR0: { value: h.r0 },
          uScale: { value: 300 },
          uCol: { value: new Color() },
        },
      }),
    [h.r0],
  );
  useEffect(() => () => (geo.dispose(), mat.dispose()), [geo, mat]);
  useEffect(() => void mat.uniforms.uCol.value.set(PAINT.dust).multiplyScalar(pal.light ? 0.85 : 0.55), [mat, pal]);
  // when each arch let go (full/partial -> free), from the simulated trace
  const breaks = useMemo(() => {
    const tr = rv.run.trace!;
    const out: { t: number; y: number; r: number }[] = [];
    tr.arch.forEach((a, i) => {
      const b = rv.cfg.blockages[i];
      if (!b) return;
      const y = wallY(h, b.at.s);
      const r = y >= h.Hc ? h.R : h.r0 + ((h.R - h.r0) * Math.max(0, y)) / h.Hc;
      for (let k = 1; k < a.length; k++) if (a[k - 1] >= 1 && a[k] < 1) out.push({ t: k * tr.dt, y, r });
    });
    return out.sort((x, y) => x.t - y.t);
  }, [rv, h]);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  useFrame(() => {
    const t = clock.t;
    const u = mat.uniforms;
    u.uT.value = t;
    u.uFlow.value = Math.min(1, rv.run.trace!.flow[stepAt(rv, t)]);
    const i = lastAt(breaks, t);
    u.uBreak.value = i >= 0 ? Math.exp(-(t - breaks[i].t) / 1.8) : 0;
    if (i >= 0) {
      u.uArchY.value = breaks[i].y;
      u.uArchR.value = breaks[i].r;
    }
    u.uScale.value = (size.height * dpr) / 2 / Math.tan((34 * Math.PI) / 360);
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={3} />;
}

