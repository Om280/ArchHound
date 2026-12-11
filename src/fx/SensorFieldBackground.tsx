import { useEffect, useRef } from 'react';
import { cssVar, useTheme } from '../theme';
import { localize } from './tdoa';

// Full-page "sensor field": a faint dot grid where every dot is a vibration sensor.
// Mouse movement sends soft wavefronts; a click/tap fires a pulse, eight nearby dots record
// its arrival (with timing jitter) and a teal crosshair settles where the TDOA fit points.
// One fixed WebGL canvas behind the content. It only renders while something is moving.

const GAP = 28; // px between dots
const WAVES = 12;
const SENS = 8;
const C_MOVE = 420; // px/s, cursor wavefronts
const C_PULSE = 640; // px/s, click pulse
const JITTER = 7; // px-equivalent timing noise per sensor

const frag = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uDpr; uniform float uTime;
uniform vec4 uWaves[${WAVES}];
uniform vec4 uPulse;
uniform vec3 uSens[${SENS}];
uniform vec3 uCross;
uniform vec3 uDot; uniform vec3 uDotHi; uniform vec3 uAmber; uniform vec3 uTeal; uniform float uBaseA;
out vec4 o;
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 c = (floor(p / ${GAP}.0) + 0.5) * ${GAP}.0;
  float dc = length(p - c);
  float e = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.0) continue;
    float age = uTime - w.z;
    float r = age * ${C_MOVE}.0;
    e += w.w * exp(-pow((length(c - w.xy) - r) / 30.0, 2.0)) * exp(-age * 1.6);
  }
  float amb = 0.0;
  if (uPulse.w > 0.0) {
    float age = uTime - uPulse.z;
    float r = age * ${C_PULSE}.0;
    amb = exp(-pow((length(c - uPulse.xy) - r) / 22.0, 2.0)) * exp(-age * 0.9);
  }
  float sens = 0.0;
  for (int i = 0; i < ${SENS}; i++) {
    vec3 s = uSens[i];
    if (s.z <= 0.0 || length(c - s.xy) > 1.0) continue;
    float since = uTime - s.z;
    if (since >= 0.0) sens = max(sens, 0.55 + 0.45 * exp(-since * 4.0));
  }
  amb = max(amb, sens * exp(-max(0.0, uTime - uPulse.z - 2.6) * 1.2));
  float rad = 1.05 + 1.3 * min(e, 1.0) + 1.6 * amb;
  float dotA = smoothstep(rad + 0.7, rad - 0.5, dc);
  vec3 col = mix(uDot, uDotHi, min(e, 1.0));
  col = mix(col, uAmber, min(amb, 1.0));
  float a = dotA * min(1.0, uBaseA + 0.45 * min(e, 1.0) + 0.6 * amb);
  // sensor ring
  if (sens > 0.0) { float ring = smoothstep(1.2, 0.0, abs(dc - 6.0)); col = mix(col, uAmber, ring); a = max(a, ring * 0.6 * sens); }
  // TDOA crosshair
  if (uCross.z > 0.0) {
    vec2 q = p - uCross.xy; float dq = length(q);
    float ring = smoothstep(1.1, 0.2, abs(dq - 9.0));
    float arms = (step(abs(q.x), 0.6) + step(abs(q.y), 0.6)) * step(13.0, dq) * step(dq, 22.0);
    float x = max(ring, arms) * uCross.z;
    col = mix(col, uTeal, x); a = max(a, x);
  }
  o = vec4(col * a, a);
}`;

const vert = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

// '#rrggbb' token -> [r,g,b] in 0..1; tokens are always 6-digit hex
const rgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function SensorFieldBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  useEffect(() => {
    // re-run on theme change: colours are baked into uniforms and the field only repaints on input
    const dark = theme === 'dark';
    const pal = { uDot: rgb(cssVar('--ink-500')), uDotHi: rgb(cssVar(dark ? '--ink-300' : '--ink-100')), uAmber: rgb(cssVar(dark ? '--amber-400' : '--amber-500')), uTeal: rgb(cssVar('--teal-400')) };
    const cv = ref.current!;
    const gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
    if (!gl) return; // no WebGL2: the plain page background stays
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn(gl.getShaderInfoLog(s));
      return s;
    };
    let prog: WebGLProgram, buf: WebGLBuffer;
    let uRes: WebGLUniformLocation | null, uDpr: typeof uRes, uTime: typeof uRes, uWaves: typeof uRes, uPulse: typeof uRes, uSens: typeof uRes, uCross: typeof uRes, uBaseA: typeof uRes;
    // (re)build GPU state; also runs after a lost context is restored
    const init = () => {
      prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, vert));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
      gl.linkProgram(prog);
      gl.useProgram(prog);
      buf = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const U = (n: string) => gl.getUniformLocation(prog, n);
      [uRes, uDpr, uTime, uWaves, uPulse, uSens, uCross, uBaseA] = ['uRes', 'uDpr', 'uTime', 'uWaves', 'uPulse', 'uSens', 'uCross', 'uBaseA'].map(U);
      for (const [k, v] of Object.entries(pal)) gl.uniform3fv(U(k), v);
      gl.uniform1f(uBaseA, dark ? 0.24 : 0.3);
    };
    init();
    // a lost context can paint as an opaque white sheet: hide it until restored
    const onLost = (e: Event) => (e.preventDefault(), (cv.style.visibility = 'hidden'));
    const onRestored = () => (init(), resize(), (cv.style.visibility = ''));
    cv.addEventListener('webglcontextlost', onLost);
    cv.addEventListener('webglcontextrestored', onRestored);

    const waves = new Float32Array(WAVES * 4);
    const sens = new Float32Array(SENS * 3);
    const pulse = new Float32Array(4);
    let wi = 0;
    let path: { x: number; y: number }[] = [];
    let fitStart = 0;
    let busyUntil = 0;
    let raf = 0;
    const t0 = performance.now();
    const now = () => (performance.now() - t0) / 1000;

    let dpr = 1;
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 1.5);
      cv.width = Math.round(innerWidth * dpr);
      cv.height = Math.round(innerHeight * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
      kick();
    };

    const draw = () => {
      raf = 0;
      if (gl.isContextLost()) return;
      const t = now();
      let cross = [0, 0, 0];
      if (path.length) {
        const k = Math.max(0, (t - fitStart) / 0.16);
        const i = Math.min(path.length - 1, Math.floor(k));
        const j = Math.min(path.length - 1, i + 1);
        const f = Math.min(1, k - i);
        const show = t < fitStart ? 0 : Math.min(1, (t - fitStart) * 5) * Math.max(0, 1 - Math.max(0, t - fitStart - 3) * 0.8);
        cross = [path[i].x + (path[j].x - path[i].x) * f, path[i].y + (path[j].y - path[i].y) * f, show];
      }
      gl.uniform2f(uRes, cv.width, cv.height);
      gl.uniform1f(uDpr, dpr);
      gl.uniform1f(uTime, t);
      gl.uniform4fv(uWaves, waves);
      gl.uniform4fv(uPulse, pulse);
      gl.uniform3fv(uSens, sens);
      gl.uniform3fv(uCross, cross);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (t < busyUntil && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const kick = (until = 0) => {
      busyUntil = Math.max(busyUntil, until);
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const still = reduced();
    let last = { x: -1e4, y: -1e4, t: 0 };
    const onMove = (e: PointerEvent) => {
      if (still || e.pointerType !== 'mouse') return;
      const t = now();
      const d = Math.hypot(e.clientX - last.x, e.clientY - last.y);
      if (d < 36 || t - last.t < 0.08) return;
      const amp = Math.min(0.55, 0.15 + d / 400);
      waves.set([e.clientX, e.clientY, t, amp], wi * 4);
      wi = (wi + 1) % WAVES;
      last = { x: e.clientX, y: e.clientY, t };
      kick(t + 2.2);
    };

    const onDown = (e: PointerEvent) => {
      if ((e.target as Element).closest?.('a,button,input,select,textarea,label,[role="button"],[data-no-pulse]')) return;
      const t = now();
      const ox = e.clientX, oy = e.clientY;
      const snap = (v: number) => (Math.floor(v / GAP) + 0.5) * GAP;
      const sensors = Array.from({ length: SENS }, (_, i) => {
        const a = (i / SENS) * Math.PI * 2 + Math.random() * 0.5;
        const r = 90 + Math.random() * 170;
        const x = snap(ox + Math.cos(a) * r), y = snap(oy + Math.sin(a) * r);
        const tau = Math.hypot(x - ox, y - oy) + (Math.random() * 2 - 1) * JITTER;
        return { x, y, tau };
      });
      const lastArrival = Math.max(...sensors.map((s) => s.tau)) / C_PULSE;
      const t0p = still ? t - 10 : t; // reduced motion: everything has already arrived
      sensors.forEach((s, i) => sens.set([s.x, s.y, t0p + s.tau / C_PULSE], i * 3));
      pulse.set([ox, oy, t0p, still ? 0 : 1]);
      const full = localize(sensors);
      path = still ? [full[full.length - 1]] : full;
      fitStart = still ? t - 0.2 : t + lastArrival + 0.1;
      if (still) {
        // hold the result on screen without animating
        sens.forEach((_, i) => i % 3 === 2 && (sens[i] = t));
        pulse[2] = t;
      }
      kick(t + (still ? 0.05 : lastArrival + 4.5));
    };

    resize();
    addEventListener('resize', resize);
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('webglcontextlost', onLost);
      cv.removeEventListener('webglcontextrestored', onRestored);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onDown);
      // no loseContext(): StrictMode remounts on the same canvas and would get a dead context
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
    };
  }, [theme]);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 h-full w-full" style={{ zIndex: 0 }} />;
}
