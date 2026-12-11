export interface WallPoint {
  /** angle around the vertical axis, radians */
  theta: number;
  /** arc length down the wall from the top rim, metres (cylinder first, then cone slant) */
  s: number;
}

export interface HopperGeom {
  R: number; // cylinder radius (m)
  H: number; // cylinder height (m)
  Hc: number; // cone height (m)
  r0: number; // outlet radius (m)
}

export type ArchState = 'free' | 'partial' | 'full';
export interface Blockage {
  at: WallPoint;
  state: ArchState;
}

export interface WaveParams {
  v0: number; // flexural wave speed in an empty vessel, m/s
  fillSlope: number; // v = v0 * (1 - fillSlope * fill)
  atten: number; // amplitude attenuation, 1/m
  dispersion: number; // pulse width doubles (x sqrt2) every `dispersion` metres
  noise: number; // additive sensor noise (amplitude units)
  jitter: number; // timing jitter, seconds (1 sigma)
  mountingDelay: number; // per-sensor mounting delay spread, seconds (1 sigma)
  mountingGain: number; // per-sensor gain spread (fraction, 1 sigma)
  blockDelay: number; // extra delay on a path straight through a full arch, seconds
  blockDamp: number; // amplitude loss on a path straight through a full arch (0..1)
  blockWidth: number; // excess-path length scale of the blockage influence, m
}

export type Excitation = 'interrogation' | 'passive';

export interface ScenarioConfig {
  seed: number;
  hopper: HopperGeom;
  cannons: WallPoint[];
  sensors: { at: WallPoint; alive: boolean }[];
  blockages: Blockage[];
  fill: number; // 0..1
  excitation: Excitation;
  wave: WaveParams;
  duration: number; // s
  onset: number; // s, when the arch(es) form
  /** Realistic mode: non-ideal plant effects (see src/sim/realism.ts). Default false = idealised model. */
  realism?: boolean;
}

export type ControllerId = 'timer' | 'fireAll' | 'nominal' | 'archhound' | 'ablation';

export type CtrlState = 'CALIBRATE' | 'SENSE' | 'LOCALIZE' | 'ACTUATE' | 'MEASURE' | 'ADAPT';

export type FirePurpose = 'calibrate' | 'interrogate' | 'clear';

export type SimEvent =
  | { t: number; kind: 'state'; state: CtrlState }
  | { t: number; kind: 'fire'; cannon: number; energy: number; purpose: FirePurpose }
  | { t: number; kind: 'detect' }
  | {
      t: number;
      kind: 'estimate';
      point: WallPoint;
      confidence: number;
      /** posterior over the localization grid, row-major [sIndex * GRID_T + thetaIndex] */
      map: number[];
      sensorsUsed: number;
      /** strength of the blockage signature vs a no-blockage fit (delta chi2); >25 confirms */
      evidence: number;
    }
  | { t: number; kind: 'waves'; cannon: number; arrivals: number[]; snr: number[]; waveforms: number[][]; t0: number; fs: number }
  | { t: number; kind: 'break'; arch: number; cannon: number }
  | { t: number; kind: 'recovered' }
  | { t: number; kind: 'caption'; text: string };

export interface Metrics {
  recovered: boolean;
  /** onset -> start of sustained recovery (flow > 80% for 3 s); censored at run end if never */
  timeToClear: number;
  firings: number; // main clearing shots
  air: number; // operating air incl. interrogation pulses, Nm3
  airCalibration: number; // one-off calibration air, Nm3
  locError: number; // geodesic error of the first estimate, m (NaN if the controller never localizes)
}

export interface Trace {
  dt: number;
  flow: number[]; // true discharge, fraction of nominal (after hopper dynamics)
  flowMeas: number[]; // load-cell reading, fraction of nominal
  air: number[]; // cumulative operating air, Nm3
  arch: number[][]; // per arch: 0 free, 1 partial, 2 full, -1 not yet formed
  tank: number[][]; // per cannon tank pressure 0..1
}

export interface RunResult {
  controller: ControllerId;
  config: ScenarioConfig;
  waveSpeed: number;
  events: SimEvent[];
  trace: Trace | null;
  metrics: Metrics;
}
