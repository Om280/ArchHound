import { BufferGeometry, DoubleSide, Float32BufferAttribute, ShaderMaterial, Vector2, Vector3, type Texture } from 'three';
import { toXYZ, wallLength } from '../sim/geometry';
import type { HopperGeom } from '../sim/types';

export const MAX_FIRES = 24;

/** wall surface with uv = (theta / 2pi, s / wallLength), so wall coordinates map 1:1 to the shader */
export function wallGeometry(h: HopperGeom): BufferGeometry {
  const L = wallLength(h);
  const cols = 96;
  const sRows = [...Array.from({ length: 21 }, (_, i) => (i / 20) * h.H), ...Array.from({ length: 30 }, (_, i) => h.H + ((i + 1) / 30) * (L - h.H))];
  const pos: number[] = [];
  const uv: number[] = [];
  for (const s of sRows)
    for (let i = 0; i <= cols; i++) {
      const theta = (i / cols) * 2 * Math.PI;
      pos.push(...toXYZ(h, { theta, s }));
      uv.push(i / cols, s / L);
    }
  const idx: number[] = [];
  for (let j = 0; j < sRows.length - 1; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      const b = a + cols + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const vert = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vView = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const frag = /* glsl */ `
#define TAU 6.28318530718
#define PI 3.14159265359
uniform float uT, uL, uR, uH, uR0, uVis, uMaxAge, uNC, uFireN, uHeatA, uEstA, uTrueN, uLight, uBase;
uniform float uFireT[${MAX_FIRES}];
uniform float uFireC[${MAX_FIRES}];
uniform float uFireE[${MAX_FIRES}];
uniform sampler2D uDist;
uniform sampler2D uHeat;
uniform vec2 uEst;
uniform vec2 uTrue[2];
uniform vec3 uTrueCol[2];
uniform vec3 uLine, uAmber, uTeal;
varying vec2 vUv; varying vec3 vN; varying vec3 vView;

float gridLine(float x) { float w = fwidth(x); return 1.0 - min(abs(fract(x - 0.5) - 0.5) / max(w, 1e-4), 1.0); }
float radiusAt(float s) { return s <= uH ? uR : uR - (s - uH) * (uR - uR0) / (uL - uH); }
vec2 wallDelta(vec2 a, vec2 b) {
  float d = mod(a.x - b.x + PI, TAU) - PI;
  return vec2(d * radiusAt(a.y), a.y - b.y);
}
// light backgrounds: composite layers "over" each other (additive glow would wash out to white)
void over(inout vec3 col, inout float a, vec3 c, float la) {
  la = clamp(la, 0.0, 1.0);
  float na = la + a * (1.0 - la);
  col = (c * la + col * a * (1.0 - la)) / max(na, 1e-4);
  a = na;
}

void main() {
  float th = vUv.x * TAU;
  float s = vUv.y * uL;
  float px = fwidth(s) * 1.4;
  vec3 n = normalize(vN);
  vec3 v = normalize(vView);
  float fres = pow(1.0 - abs(dot(n, v)), 3.0);
  bool light = uLight > 0.5;
  vec3 col = light ? uLine : vec3(0.50, 0.58, 0.70) * (0.04 + 0.6 * fres);
  float a = uBase * (light ? 0.03 + 0.42 * fres : 0.04 + 0.34 * fres);

  // hairline rings every 0.5 m down the wall, meridians every 15 degrees, seam between cylinder and cone
  float g = max(gridLine(s / 0.5) * 0.45, gridLine(th / (TAU / 24.0)) * 0.25);
  g = max(g, 1.0 - min(abs(s - uH) / px, 1.0)) * uBase;
  if (light) over(col, a, uLine, g * 0.4);
  else { col += vec3(0.62, 0.68, 0.78) * g * 0.32; a += g * 0.16; }

  // localization posterior (teal), with iso-lines
  float hm = texture2D(uHeat, vec2(vUv.x + 0.5 / 48.0, vUv.y)).r;
  float heat = pow(hm, 0.35) * uHeatA;
  float iso = gridLine(hm * 5.0) * step(0.1, hm) * uHeatA;
  if (light) over(col, a, uTeal, heat * 0.5 + iso * 0.7);
  else { col += uTeal * (heat * 0.95 + iso * 0.7); a += heat * 0.5 + iso * 0.35; }

  // flexural wave rings from each recent firing (geodesic distance texture per cannon)
  float vy = clamp(vUv.y, 0.5 / 40.0, 1.0 - 0.5 / 40.0);
  for (int i = 0; i < ${MAX_FIRES}; i++) {
    if (float(i) >= uFireN) break;
    float age = uT - uFireT[i];
    if (age < 0.0 || age > uMaxAge) continue;
    float d = texture2D(uDist, vec2(vUv.x, (uFireC[i] + vy) / uNC)).r;
    float E = uFireE[i];
    float w = 0.05 + 0.14 * E;
    float ring = exp(-pow((d - age * uVis) / w, 2.0)) * (0.3 + 1.7 * E) * exp(-0.12 * d) * (1.0 - age / uMaxAge);
    if (light) over(col, a, uAmber, ring * 0.9);
    else { col += uAmber * ring * 2.4; a += ring * 0.8; }
  }

  // estimate crosshair (teal)
  if (uEstA > 0.0) {
    vec2 dd = wallDelta(vec2(th, s), uEst);
    float rr = length(dd);
    float ringE = 1.0 - smoothstep(0.0, px, abs(rr - 0.24));
    float arm = step(0.1, rr) * step(rr, 0.5);
    float cr = max(1.0 - smoothstep(0.0, px, abs(dd.x)), 1.0 - smoothstep(0.0, px, abs(dd.y))) * arm;
    float ce = max(ringE, cr) * uEstA;
    if (light) over(col, a, uTeal, ce);
    else { col += uTeal * ce * 2.2; a += ce; }
  }

  // true blockage: dashed ring
  for (int k = 0; k < 2; k++) {
    if (float(k) >= uTrueN) break;
    vec2 dd = wallDelta(vec2(th, s), uTrue[k]);
    float rr = length(dd);
    float ring = (1.0 - smoothstep(0.0, px * 1.5, abs(rr - 0.36))) * step(0.0, sin(atan(dd.y, dd.x) * 10.0));
    if (light) over(col, a, uTrueCol[k], ring);
    else { col += uTrueCol[k] * ring * 1.8; a += ring * 0.9; }
  }

  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;

export function makeWallMaterial(h: HopperGeom, dist: Texture, heat: Texture, nCannons: number) {
  return new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uT: { value: 0 },
      uL: { value: wallLength(h) },
      uR: { value: h.R },
      uH: { value: h.H },
      uR0: { value: h.r0 },
      uVis: { value: 12 },
      uMaxAge: { value: 1 },
      uNC: { value: nCannons },
      uFireN: { value: 0 },
      uFireT: { value: new Float32Array(MAX_FIRES) },
      uFireC: { value: new Float32Array(MAX_FIRES) },
      uFireE: { value: new Float32Array(MAX_FIRES) },
      uDist: { value: dist },
      uHeat: { value: heat },
      uHeatA: { value: 0 },
      uEst: { value: new Vector2() },
      uEstA: { value: 0 },
      uTrue: { value: [new Vector2(), new Vector2()] },
      uTrueCol: { value: [new Vector3(), new Vector3()] },
      uTrueN: { value: 0 },
      uLight: { value: 0 },
      uBase: { value: 1 },
      uLine: { value: new Vector3(0.2, 0.22, 0.26) },
      // dark-theme defaults (HDR, feed the bloom); light theme overrides them from CSS tokens
      uAmber: { value: new Vector3(1.0, 0.71, 0.28) },
      uTeal: { value: new Vector3(0.18, 0.9, 0.79) },
    },
  });
}
