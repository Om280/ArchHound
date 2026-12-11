import { Grid, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DataTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, PerspectiveCamera, RedFormat, RepeatWrapping, Spherical, Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { fromXYZ, GRID_S, GRID_T, toXYZ } from '../sim/geometry';
import { usePalette, type Palette } from './palette';
import { Accelerometers, AirCannons, Dust, orient, ShadowOnce, StudioEnv, Vessel, wallNormal } from './Plant';
import type { HopperGeom, WallPoint } from '../sim/types';
import { clock } from './clock';
import { Particles } from './Particles';
import { distanceTexture, lastAt, stateAt, stepAt, VIS_SPEED, WAVE_MAX_AGE, type RunView } from './runData';
import { makeWallMaterial, MAX_FIRES, wallGeometry } from './wallMaterial';

// dark theme keeps the original HDR marker colours (they feed the bloom); light theme takes CSS tokens
const DARK = { red: new Color(1, 0.36, 0.36), ok: new Color(0.49, 0.86, 0.44), dim: new Color(0.45, 0.2, 0.2), amber: new Color(1, 0.71, 0.28), teal: new Color(0.18, 0.9, 0.79) };
// schematic hardware (idealised mode): gunmetal greys that read on both the light and dark backdrop
const DARK_LAMP = new Color(1.6, 1.1, 0.45);
const DARK_FLASH = new Color(4, 2.6, 0.9);
const DARK_DEAD = new Color(1.4, 0.3, 0.3);
const METAL = { body: '#2a2f3a', barrel: '#3a4150', nozzle: '#5b6270' };

function Wall({ rv, onPick, pal, real }: { rv: RunView; onPick?: (p: WallPoint, add: boolean) => void; pal: Palette; real: boolean }) {
  const h = rv.cfg.hopper;
  const geo = useMemo(() => wallGeometry(h), [h]);
  const heat = useMemo(() => {
    const t = new DataTexture(new Uint8Array(GRID_T * GRID_S), GRID_T, GRID_S, RedFormat);
    t.magFilter = t.minFilter = LinearFilter;
    t.wrapS = RepeatWrapping;
    t.needsUpdate = true;
    return t;
  }, []);
  const mat = useMemo(() => makeWallMaterial(h, distanceTexture(rv.cfg), heat, rv.cfg.cannons.length), [h, rv.cfg, heat]);
  useEffect(() => () => (geo.dispose(), mat.dispose()), [geo, mat]);
  const cols = useMemo(
    () => (pal.light ? { red: pal.red, ok: pal.ok, dim: pal.ink500, amber: pal.amber, teal: pal.teal } : DARK),
    [pal],
  );
  useEffect(() => {
    const u = mat.uniforms;
    u.uLight.value = pal.light ? 1 : 0;
    u.uBase.value = real ? 0 : 1; // realistic: the steel shell is the wall, this mesh only carries the overlay
    u.uLine.value.set(pal.ink300.r, pal.ink300.g, pal.ink300.b);
    u.uAmber.value.set(cols.amber.r, cols.amber.g, cols.amber.b);
    u.uTeal.value.set(cols.teal.r, cols.teal.g, cols.teal.b);
  }, [mat, pal, real, cols]);
  const shown = useRef(-2);

  useFrame(() => {
    const t = clock.t;
    const u = mat.uniforms;
    u.uT.value = t;
    u.uVis.value = VIS_SPEED;
    u.uMaxAge.value = WAVE_MAX_AGE;
    // recent firings, newest first
    const last = lastAt(rv.fires, t);
    let n = 0;
    for (let i = last; i >= 0 && n < MAX_FIRES; i--) {
      const f = rv.fires[i];
      if (t - f.t > WAVE_MAX_AGE) break;
      u.uFireT.value[n] = f.t;
      u.uFireC.value[n] = f.cannon;
      u.uFireE.value[n] = f.energy;
      n++;
    }
    u.uFireN.value = n;
    // posterior: latest estimate at or before t, fades in, fades after recovery
    const ei = lastAt(rv.estimates, t);
    if (ei !== shown.current) {
      shown.current = ei;
      if (ei >= 0) {
        const m = rv.estimates[ei].map;
        let mx = 0;
        for (const v of m) mx = Math.max(mx, v);
        const d = heat.image.data as Uint8Array;
        for (let i = 0; i < m.length; i++) d[i] = Math.round((m[i] / (mx || 1)) * 255);
        heat.needsUpdate = true;
      }
    }
    const fade = t > rv.clearAt + 1 ? Math.max(0, 1 - (t - rv.clearAt - 1) / 2) : 1;
    if (ei >= 0) {
      const e = rv.estimates[ei];
      const a = Math.min(1, (t - e.t) / 0.5) * fade;
      u.uHeatA.value = a * 0.85;
      u.uEstA.value = a;
      u.uEst.value.set(((e.point.theta % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), e.point.s);
    } else u.uHeatA.value = u.uEstA.value = 0;
    // truth markers
    const tr = rv.run.trace!;
    const k = stepAt(rv, t);
    const bl = rv.cfg.blockages.slice(0, 2);
    u.uTrueN.value = bl.length;
    bl.forEach((b, i) => {
      u.uTrue.value[i].set(b.at.theta, b.at.s);
      const st = tr.arch[i]?.[k] ?? -1;
      const c = st >= 1 ? cols.red : st === 0 ? cols.ok : cols.dim;
      u.uTrueCol.value[i].set(c.r, c.g, c.b);
    });
  });

  const down = useRef<[number, number]>([0, 0]);
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (!onPick) return;
    const [x0, y0] = down.current;
    if (Math.hypot(e.nativeEvent.clientX - x0, e.nativeEvent.clientY - y0) > 4) return; // was an orbit drag
    e.stopPropagation();
    const p = fromXYZ(h, e.point.x, e.point.y, e.point.z);
    onPick(p, e.nativeEvent.shiftKey);
  };
  return (
    <mesh
      geometry={geo}
      material={mat}
      renderOrder={2}
      onPointerDown={(e) => (down.current = [e.nativeEvent.clientX, e.nativeEvent.clientY])}
      onClick={click}
      onPointerOver={() => onPick && (document.body.style.cursor = 'crosshair')}
      onPointerOut={() => (document.body.style.cursor = '')}
    />
  );
}

function Cannons({ rv, pal }: { rv: RunView; pal: Palette }) {
  const h = rv.cfg.hopper;
  const units = useMemo(
    () =>
      rv.cfg.cannons.map((c) => {
        const n = wallNormal(h, c);
        const p = new Vector3(...toXYZ(h, c));
        return { n, p, q: orient(n) };
      }),
    [rv.cfg.cannons, h],
  );
  const groups = useRef<(Group | null)[]>([]);
  const flashes = useRef<(Mesh | null)[]>([]);
  useFrame(() => {
    const t = clock.t;
    units.forEach((u, k) => {
      const g = groups.current[k];
      const fl = flashes.current[k];
      if (!g || !fl) return;
      const list = rv.firesBy[k] ?? [];
      const i = lastAt(list, t);
      let recoil = 0;
      let flash = 0;
      let big = false;
      if (i >= 0) {
        const f = list[i];
        const age = t - f.t;
        big = f.purpose === 'clear';
        flash = Math.exp(-age / (big ? 0.18 : 0.06)) * (big ? 1 : 0.5);
        recoil = big ? Math.exp(-age / 0.2) * 0.12 : 0;
      }
      g.position.copy(u.p).addScaledVector(u.n, 0.16 + recoil);
      const s = flash < 0.01 ? 0 : (big ? 0.55 : 0.16) * (0.4 + flash);
      fl.scale.setScalar(s);
      (fl.material as MeshBasicMaterial).opacity = Math.min(1, flash * 1.4);
    });
  });
  return (
    <>
      {units.map((u, k) => (
        <group key={k}>
          <group ref={(g) => void (groups.current[k] = g)} quaternion={u.q}>
            {/* local +z points outward; barrel points into the wall */}
            <mesh position={[0, 0, 0.12]}>
              <boxGeometry args={[0.34, 0.34, 0.16]} />
              <meshStandardMaterial color={METAL.body} metalness={0.6} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0, 0.34]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.16, 0.16, 0.36, 20]} />
              <meshStandardMaterial color={METAL.barrel} metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, -0.06]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.07, 0.09, 0.22, 16]} />
              <meshStandardMaterial color={METAL.nozzle} metalness={0.8} roughness={0.25} />
            </mesh>
            <mesh position={[0, 0.18, 0.2]}>
              <boxGeometry args={[0.06, 0.02, 0.06]} />
              <meshBasicMaterial color={pal.light ? pal.amber : DARK_LAMP} toneMapped={false} />
            </mesh>
          </group>
          <mesh ref={(m) => void (flashes.current[k] = m)} position={u.p.clone().addScaledVector(u.n, -0.08)} scale={0}>
            <sphereGeometry args={[1, 20, 14]} />
            <meshBasicMaterial color={pal.light ? pal.amber : DARK_FLASH} toneMapped={false} transparent depthWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Sensors({ rv, pal }: { rv: RunView; pal: Palette }) {
  const h = rv.cfg.hopper;
  const units = useMemo(
    () =>
      rv.cfg.sensors.map((s) => {
        const n = wallNormal(h, s.at);
        return { n, p: new Vector3(...toXYZ(h, s.at)).addScaledVector(n, 0.04), q: orient(n), alive: s.alive };
      }),
    [rv.cfg.sensors, h],
  );
  const leds = useRef<(MeshBasicMaterial | null)[]>([]);
  useFrame(() => {
    const t = clock.t;
    const last = lastAt(rv.fires, t);
    units.forEach((u, m) => {
      const mat = leds.current[m];
      if (!mat) return;
      if (!u.alive) return void mat.color.setRGB(0.06, 0.06, 0.07);
      let I = 0;
      for (let i = last; i >= 0; i--) {
        const f = rv.fires[i];
        const age = t - f.t;
        if (age > WAVE_MAX_AGE) break;
        const arr = (rv.sensorDist[f.cannon]?.[m] ?? 99) / VIS_SPEED;
        I = Math.max(I, Math.exp(-(((age - arr) / 0.05) ** 2)) * (0.4 + f.energy));
      }
      mat.color.setRGB(0.12 + 3.2 * I, 0.16 + 2.2 * I, 0.18 + 0.7 * I);
    });
  });
  return (
    <>
      {units.map((u, m) => (
        <group key={m} position={u.p} quaternion={u.q}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.13, 0.13, 0.06, 24]} />
            <meshStandardMaterial color={u.alive ? METAL.barrel : METAL.body} metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.035]}>
            <circleGeometry args={[0.05, 16]} />
            <meshBasicMaterial ref={(x) => void (leds.current[m] = x)} toneMapped={false} />
          </mesh>
          {!u.alive &&
            [1, -1].map((d) => (
              <mesh key={d} position={[0, 0, 0.045]} rotation={[0, 0, (d * Math.PI) / 4]}>
                <planeGeometry args={[0.34, 0.035]} />
                <meshBasicMaterial color={pal.light ? pal.red : DARK_DEAD} toneMapped={false} />
              </mesh>
            ))}
        </group>
      ))}
    </>
  );
}

function Structure({ h, pal }: { h: HopperGeom; pal: Palette }) {
  const hoop = pal.light ? pal.ink500 : METAL.nozzle;
  const top = h.Hc + h.H;
  return (
    <group>
      {/* rim, seam and outlet hoops */}
      {[
        [top, h.R],
        [h.Hc, h.R],
        [0, h.r0],
      ].map(([y, r], i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r, 0.025, 8, 96]} />
          <meshStandardMaterial color={hoop} metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      {/* legs */}
      {[0, 1, 2, 3].map((i) => {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const len = h.Hc + 2.6;
        return (
          <mesh key={i} position={[Math.cos(a) * (h.R + 0.05), h.Hc - len / 2, Math.sin(a) * (h.R + 0.05)]}>
            <boxGeometry args={[0.08, len, 0.08]} />
            <meshStandardMaterial color={pal.light ? pal.ink300 : METAL.body} metalness={0.6} roughness={0.5} />
          </mesh>
        );
      })}
      {/* load-cell platform under the outlet */}
      <mesh position={[0, -2.5, 0]}>
        <cylinderGeometry args={[0.9, 0.95, 0.12, 48]} />
        <meshStandardMaterial color={pal.light ? pal.ink500 : pal.ink800} metalness={0.4} roughness={0.6} />
      </mesh>
    </group>
  );
}

function CameraRig({ rv, reduced }: { rv: RunView; reduced: boolean }) {
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const camera = useThree((s) => s.camera);
  const goal = useRef<{ target: Vector3; az: number | null; pol: number; dist: number } | null>(null);
  const key = useRef('');
  const sph = useMemo(() => new Spherical(), []);
  const off = useMemo(() => new Vector3(), []);
  useEffect(() => {
    if (!controls) return;
    const stop = () => void (goal.current = null); // any user input interrupts the easing
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controls]);
  useFrame((_, dt) => {
    if (!controls || reduced) return;
    const t = clock.t;
    const st = stateAt(rv, t);
    const ei = lastAt(rv.estimates, t);
    const focus = st === 'LOCALIZE' || st === 'ACTUATE' || st === 'ADAPT' ? (ei >= 0 ? 'est' + ei : 'act') : st === 'MEASURE' ? 'out' : 'all';
    if (focus !== key.current) {
      key.current = focus;
      if (focus.startsWith('est')) {
        const p = rv.estimates[ei].point;
        const y = toXYZ(rv.cfg.hopper, p)[1];
        goal.current = { target: new Vector3(0, Math.max(1.6, y + 0.4), 0), az: Math.atan2(Math.cos(p.theta), Math.sin(p.theta)), pol: 1.2, dist: 17 };
      } else if (focus === 'out') goal.current = { target: new Vector3(0, 1.6, 0), az: null, pol: 1.2, dist: 17 };
      else goal.current = { target: new Vector3(0, 2.3, 0), az: null, pol: 1.25, dist: 19.5 };
    }
    const g = goal.current;
    if (!g) return;
    // narrow panes need more distance to fit the 9 m tall rig
    const fit = Math.max(1, 1.15 / (camera as PerspectiveCamera).aspect);
    const dist = g.dist * fit;
    const k = 1 - Math.exp(-dt * 1.6);
    controls.target.lerp(g.target, k);
    off.copy(camera.position).sub(controls.target);
    sph.setFromVector3(off);
    sph.radius += (dist - sph.radius) * k;
    sph.phi += (g.pol - sph.phi) * k;
    if (g.az !== null) {
      const d = Math.atan2(Math.sin(g.az - sph.theta), Math.cos(g.az - sph.theta));
      sph.theta += d * k;
    }
    camera.position.copy(controls.target).add(off.setFromSpherical(sph));
    if (controls.target.distanceTo(g.target) < 0.01 && Math.abs(sph.radius - dist) < 0.02) goal.current = null;
  });
  return null;
}

function AllowScroll() {
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls);
  useEffect(() => {
    gl.domElement.style.touchAction = 'pan-y';
  }, [gl, controls]);
  return null;
}

export interface HopperSceneProps {
  rv: RunView;
  panes: number;
  reduced: boolean;
  onPick?: (p: WallPoint, add: boolean) => void;
}

function ClearColor({ color }: { color: string }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => gl.setClearColor(color), [gl, color]);
  return null;
}

export default function HopperScene({ rv, panes, reduced, onPick }: HopperSceneProps) {
  const h = rv.cfg.hopper;
  const pal = usePalette();
  const real = !!rv.cfg.realism;
  const many = panes > 2;
  const shadows = real && !many;
  const count = many ? 1800 : 3000;
  // on touch screens the view must not swallow page scrolling: no orbiting, taps still place blockages
  const coarse = useMemo(() => matchMedia('(pointer: coarse)').matches, []);
  return (
    <Canvas
      dpr={[1, many ? 1.5 : 2]}
      shadows
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      camera={{ position: [14, 8, 14], fov: 34, near: 0.1, far: 100 }}
      onCreated={({ scene }) => void (scene.background = null)}
    >
      <ClearColor color={pal.bg} />
      {real ? (
        <>
          <StudioEnv pal={pal} />
          <hemisphereLight args={[pal.light ? '#ffffff' : '#c9d4e6', pal.light ? '#b8b2a6' : '#1a1c20', pal.light ? 0.9 : 0.45]} />
          <directionalLight
            position={[7, 14, 6]}
            intensity={pal.light ? 2.2 : 1.8}
            castShadow={shadows}
            shadow-mapSize={[512, 512]}
            shadow-bias={-0.0005}
            shadow-camera-left={-7}
            shadow-camera-right={7}
            shadow-camera-top={9}
            shadow-camera-bottom={-5}
          />
          <directionalLight position={[-8, 4, -6]} intensity={0.5} />
          {shadows && <ShadowOnce dep={rv} />}
          <Vessel h={h} shadows={shadows} pal={pal} />
          <AirCannons rv={rv} pal={pal} shadows={shadows} />
          <Accelerometers rv={rv} pal={pal} />
          <Dust rv={rv} pal={pal} />
        </>
      ) : (
        <>
          <ambientLight intensity={pal.light ? 0.9 : 0.35} />
          <directionalLight position={[6, 12, 4]} intensity={pal.light ? 2 : 1.6} />
          <directionalLight position={[-8, 4, -6]} intensity={0.5} color="#9fb4ff" />
          {!pal.light && <pointLight position={[0, -1.5, 0]} intensity={4} distance={6} color="#ffb547" />}
          <Structure h={h} pal={pal} />
          <Cannons rv={rv} pal={pal} />
          <Sensors rv={rv} pal={pal} />
          <Grid
            position={[0, -2.56, 0]}
            infiniteGrid
            cellSize={0.5}
            sectionSize={2.5}
            cellColor={pal.light ? pal.ink700 : pal.ink800}
            sectionColor={pal.light ? pal.ink500 : pal.ink700}
            fadeDistance={34}
            fadeStrength={2}
            cellThickness={0.6}
            sectionThickness={1}
          />
        </>
      )}
      <Particles rv={rv} count={count} pal={pal} real={real} />
      <Wall rv={rv} onPick={onPick} pal={pal} real={real} />
      <OrbitControls makeDefault enabled={!coarse} enableDamping dampingFactor={0.08} minDistance={6} maxDistance={34} maxPolarAngle={1.72} target={[0, 2.6, 0]} enablePan={false} />
      <CameraRig rv={rv} reduced={reduced} />
      {coarse && <AllowScroll />}
      {/* the composer also provides the anti-aliasing (antialias is off), so it stays in light mode; bloom does not (it washes out on light) */}
      <EffectComposer multisampling={many ? 0 : 4}>
        {!pal.light ? <Bloom mipmapBlur intensity={real ? 0.45 : 0.9} luminanceThreshold={0.9} luminanceSmoothing={0.2} /> : null}
        <Vignette offset={0.3} darkness={pal.light ? 0.18 : 0.55} />
      </EffectComposer>
    </Canvas>
  );
}
