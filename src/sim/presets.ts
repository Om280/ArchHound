import type { Blockage, ScenarioConfig } from './types';

const hopper = { R: 1.5, H: 4, Hc: 3, r0: 0.3 };
const coneMid = 4 + 1.6; // s on the cone, roughly mid-slant

export const DEFAULT_WAVE = {
  v0: 2400,
  fillSlope: 0.25,
  atten: 0.15,
  dispersion: 4,
  noise: 0.01,
  jitter: 0.01e-3,
  mountingDelay: 0.08e-3,
  mountingGain: 0.15,
  blockDelay: 0.3e-3,
  blockDamp: 0.4,
  blockWidth: 0.08,
};

const cannons = [0, 1, 2, 3].map((i) => ({ theta: (i * Math.PI) / 2 - Math.PI / 4 + 0.0001, s: coneMid }));
const sensors = [
  { theta: 0, s: 3.3 },
  { theta: (2 * Math.PI) / 3, s: 3.3 },
  { theta: (-2 * Math.PI) / 3, s: 3.3 },
  { theta: Math.PI / 3, s: 6.4 },
  { theta: Math.PI, s: 6.4 },
  { theta: -Math.PI / 3, s: 6.4 },
].map((at) => ({ at, alive: true }));

export function baseConfig(seed = 1): ScenarioConfig {
  return {
    seed,
    hopper: { ...hopper },
    cannons: cannons.map((c) => ({ ...c })),
    sensors: sensors.map((s) => ({ at: { ...s.at }, alive: true })),
    blockages: [{ at: { theta: 0.6, s: 5.9 }, state: 'full' }],
    fill: 0.7,
    excitation: 'interrogation',
    wave: { ...DEFAULT_WAVE },
    duration: 60,
    onset: 4,
  };
}

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  make: (seed: number) => ScenarioConfig;
}

const withBlock = (c: ScenarioConfig, blockages: Blockage[]) => ({ ...c, blockages });

export const PRESETS: Preset[] = [
  {
    id: 'clean',
    name: 'Clean wall',
    blurb: 'Quiet plant, all six sensors healthy, one full arch on the cone.',
    make: (seed) => baseConfig(seed),
  },
  {
    id: 'noisy',
    name: 'Noisy plant',
    blurb: 'Three times the sensor noise and timing jitter of the clean case.',
    make: (seed) => {
      const c = baseConfig(seed);
      c.wave.noise = 0.03;
      c.wave.jitter = 0.03e-3;
      return c;
    },
  },
  {
    id: 'partial',
    name: 'Partial arch',
    blurb: 'Material still trickles past a partial arch: a weaker signature, a smaller flow drop.',
    make: (seed) => withBlock(baseConfig(seed), [{ at: { theta: -1.9, s: 5.4 }, state: 'partial' }]),
  },
  {
    id: 'two',
    name: 'Two blockages',
    blurb: 'Two arches on opposite sides of the cone. Flow only returns when both are cleared.',
    make: (seed) =>
      withBlock(baseConfig(seed), [
        { at: { theta: 0.6, s: 5.9 }, state: 'full' },
        { at: { theta: 0.6 + Math.PI, s: 5.2 }, state: 'full' },
      ]),
  },
  {
    id: 'failure',
    name: 'Sensor failure + heavy noise',
    blurb: 'Two of the six sensors are dead and sensor noise is very high.',
    make: (seed) => {
      const c = baseConfig(seed);
      c.sensors[1].alive = false;
      c.sensors[4].alive = false;
      c.wave.noise = 0.1;
      c.wave.jitter = 0.05e-3;
      return c;
    },
  },
];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
