import { fitCalibration, SNR_GATE, type Calibration } from './calibration';
import { breakProb, makeController, PHYS, type Plant } from './controllers';
import { geodesic, gridPoint, toXYZ } from './geometry';
import { GRID_N, localizeDelays, localizeTdoa, type Estimate, type PathTables } from './localize';
import { gauss, rngFor, STREAM } from './rng';
import type { ControllerId, CtrlState, Metrics, RunResult, ScenarioConfig, SimEvent, Trace, WallPoint } from './types';
import { addCorrelatedNoise, maybeSpike, REAL } from './realism';
import { addNoise, addPulse, FS, measureArrival, pulseAmp, pulseSigma, WIN, WIN_LEAD } from './waves';

// ---------- geometry tables, cached per hopper/cannon/sensor layout ----------
interface Tables extends PathTables {
  dCS: number[][]; // cannon -> sensor
  dGC: Float32Array; // grid -> cannon  (GRID_N * N)
  dGS: Float32Array; // grid -> sensor  (GRID_N * M)
  gridXYZ: Float32Array;
}
const tableCache = new Map<string, Tables>();
export function tablesFor(cfg: ScenarioConfig): Tables {
  const key = JSON.stringify([cfg.hopper, cfg.cannons, cfg.sensors.map((s) => s.at)]);
  const hit = tableCache.get(key);
  if (hit) return hit;
  const h = cfg.hopper;
  const N = cfg.cannons.length;
  const M = cfg.sensors.length;
  const dCS = cfg.cannons.map((c) => cfg.sensors.map((s) => geodesic(h, c, s.at)));
  const dGC = new Float32Array(GRID_N * N);
  const dGS = new Float32Array(GRID_N * M);
  const excess = new Float32Array(GRID_N * N * M);
  const gridXYZ = new Float32Array(GRID_N * 3);
  for (let g = 0; g < GRID_N; g++) {
    const p = gridPoint(h, g);
    gridXYZ.set(toXYZ(h, p), g * 3);
    for (let k = 0; k < N; k++) dGC[g * N + k] = geodesic(h, p, cfg.cannons[k]);
    for (let s = 0; s < M; s++) dGS[g * M + s] = geodesic(h, p, cfg.sensors[s].at);
    for (let k = 0; k < N; k++)
      for (let s = 0; s < M; s++) excess[g * N * M + k * M + s] = dGC[g * N + k] + dGS[g * M + s] - dCS[k][s];
  }
  const t: Tables = { dCS, dGC, dGS, excess, N, M, gridXYZ };
  if (tableCache.size > 16) tableCache.clear();
  tableCache.set(key, t);
  return t;
}

export const waveSpeed = (cfg: ScenarioConfig, fill = cfg.fill) => cfg.wave.v0 * (1 - cfg.wave.fillSlope * fill);

export interface RunOptions {
  record?: boolean;
  timerInterval?: number;
}

export function runScenario(cfg: ScenarioConfig, controller: ControllerId, opts: RunOptions = {}): RunResult {
  const record = opts.record ?? true;
  const h = cfg.hopper;
  const tb = tablesFor(cfg);
  const { N, M } = tb;
  const dt = PHYS.dt;
  const steps = Math.round(cfg.duration / dt);
  const v = waveSpeed(cfg);
  const vNom = waveSpeed(cfg, PHYS.vNominalFill);
  const W = cfg.wave;

  // scenario stream: unit-to-unit variation, identical for every controller
  const rs = rngFor(cfg.seed, STREAM.scenario);
  const sOff = cfg.sensors.map(() => W.mountingDelay * gauss(rs));
  const sGain = cfg.sensors.map((s) => (s.alive ? Math.max(0.2, 1 + W.mountingGain * gauss(rs)) : 0));
  const cLat = cfg.cannons.map(() => 0.05e-3 * gauss(rs));

  const arches = cfg.blockages.map((b) => ({
    at: b.at,
    initial: b.state,
    state: 'free' as 'free' | 'partial' | 'full',
    formed: false,
    reformAt: Infinity,
    reforms: 0,
  }));
  // realistic mode only: extra scenario draws come after all idealised draws, so idealised runs are unchanged
  const real = !!cfg.realism;
  const drift = real ? Math.max(-0.05, Math.min(0.05, REAL.speedDrift * gauss(rs))) : 0;
  const cGain = cfg.cannons.map(() => (real ? Math.exp(REAL.cannonEnergySd * gauss(rs)) : 1));
  const cohesion = arches.map(() => (real ? Math.exp(REAL.cohesionSd * gauss(rs)) : 1));
  const lcPhase = real ? 2 * Math.PI * rs() : 0;
  /** wave speed at time t: thermal drift since calibration (t=0) plus the fill falling as material discharges */
  const vAt = (tt: number) =>
    real ? waveSpeed(cfg, Math.max(0, cfg.fill - REAL.fillFall * tt)) * (1 + drift * Math.min(1, tt / Math.max(1, cfg.onset))) : v;
  let lcF = 1; // lagged load-cell signal (realistic mode)
  const shocks: { t: number; s: number }[] = [];
  const dArchC = arches.map((a) => cfg.cannons.map((c) => geodesic(h, a.at, c)));
  const dArchS = arches.map((a) => cfg.sensors.map((s) => geodesic(h, a.at, s.at)));

  let step = 0;
  let t = 0;
  let flow = 1;
  let flowMeas = 1;
  let lowFor = 0;
  let air = 0;
  let airCal = 0;
  let firings = 0;
  let firstEst: Estimate | null = null;
  let pulseSeq = 0; // pulse counter within this step, keys noise draws
  const tank = new Array(N).fill(1);
  const events: SimEvent[] = [];
  const ev = (e: SimEvent) => record && events.push(e);
  let curState: CtrlState | null = null;

  const trace: Trace | null = record
    ? { dt, flow: [], flowMeas: [], air: [], arch: arches.map(() => []), tank: cfg.cannons.map(() => []) }
    : null;

  const nearXYZ = (a: number, b: number) => {
    const G = tb.gridXYZ;
    return Math.hypot(G[a * 3] - G[b * 3], G[a * 3 + 1] - G[b * 3 + 1], G[a * 3 + 2] - G[b * 3 + 2]) < 0.6;
  };

  const oneBuf = new Float32Array(WIN);
  /** synthesize one cannon pulse at all sensors; window centred on the nominal prediction */
  function pulseWindows(k: number, energy: number, reps: number, keyA: number, keepWave: boolean) {
    const arrivals: number[] = [];
    const snr: number[] = [];
    const waveforms: number[][] = [];
    for (let s = 0; s < M; s++) {
      const d = tb.dCS[k][s];
      const centre = d / vNom;
      const t0 = centre - WIN_LEAD;
      // blockage influence on this path
      let delay = 0;
      let keep = 1;
      arches.forEach((a, ai) => {
        if (!a.formed || a.state === 'free') return;
        const sev = a.state === 'full' ? 1 : 0.5;
        const e = dArchC[ai][k] + dArchS[ai][s] - d;
        const inf = Math.exp(-Math.max(0, e) / W.blockWidth);
        delay += W.blockDelay * sev * inf;
        keep *= 1 - W.blockDamp * sev * inf;
      });
      const sig = pulseSigma(d, W.dispersion);
      const amp = sGain[s] * pulseAmp(d, energy * cGain[k], W.atten) * keep;
      const x = new Float32Array(WIN);
      const one = oneBuf;
      for (let r = 0; r < reps; r++) {
        const rn = rngFor(cfg.seed, STREAM.noise, keyA, k, s, r);
        const ta = d / vAt(t) + sOff[s] + cLat[k] + delay + W.jitter * gauss(rn) + (real ? REAL.valveJitter * gauss(rn) : 0) - t0;
        one.fill(0);
        addPulse(one, ta, amp, sig);
        addNoise(one, W.noise, rn);
        if (real) {
          addCorrelatedNoise(one, REAL.corrNoise * W.noise, REAL.corrTau, FS, rn);
          maybeSpike(one, REAL.spikeAmp * W.noise, REAL.spikeProb, rn);
        }
        for (let n = 0; n < WIN; n++) x[n] += one[n] / reps;
      }
      const m = measureArrival(x, WIN_LEAD - 1.5e-3, WIN_LEAD + 1.5e-3, pulseSigma(d, W.dispersion));
      arrivals.push(m.t + t0);
      snr.push(m.snr);
      if (keepWave) waveforms.push(Array.from(x.filter((_, n) => n % 2 === 0)));
    }
    return { arrivals, snr, waveforms, t0: tb.dCS[k][0] / vNom - WIN_LEAD };
  }

  function chargeAir(energy: number, cal: boolean) {
    const a = energy * PHYS.airPerShot;
    if (cal) airCal += a;
    else air += a;
  }

  const plant: Plant = {
    get t() {
      return t;
    },
    nCannons: N,
    flow: () => flowMeas,
    lowFor: () => lowFor,
    resetDetect: () => {
      lowFor = 0;
    },
    ready: (k) => tank[k] >= 0.95,
    fire(k, energy) {
      if (tank[k] < 0.95) return false;
      energy = Math.min(1, Math.max(0, energy)); // safety limit
      tank[k] = Math.max(0, tank[k] - energy);
      chargeAir(energy, false);
      firings++;
      ev({ t, kind: 'fire', cannon: k, energy, purpose: 'clear' });
      arches.forEach((a, ai) => {
        if (!a.formed || a.state === 'free') return;
        const p = breakProb(dArchC[ai][k], (energy * cGain[k]) / cohesion[ai], a.state);
        if (rngFor(cfg.seed, STREAM.arch, step, k, ai)() < p) {
          const partial = real && a.state === 'full' && rngFor(cfg.seed, STREAM.arch, step, k, ai, 1)() < REAL.partialBreak;
          a.state = partial ? 'partial' : 'free';
          if (!partial) {
            ev({ t, kind: 'break', arch: ai, cannon: k });
            if (real && a.reforms < REAL.maxReforms && rngFor(cfg.seed, STREAM.arch, step, k, ai, 2)() < REAL.reformProb)
              a.reformAt = t + REAL.reformMin + (REAL.reformMax - REAL.reformMin) * rngFor(cfg.seed, STREAM.arch, step, k, ai, 3)();
          }
        }
      });
      if (real) shocks.push({ t, s: rngFor(cfg.seed, STREAM.loadcell, step, k, 99)() < 0.5 ? -1 : 1 });
      return true;
    },
    state(s) {
      if (s !== curState) ev({ t, kind: 'state', state: s });
      curState = s;
    },
    caption: (text) => ev({ t, kind: 'caption', text }),
    detected: () => ev({ t, kind: 'detect' }),
    recovered: () => ev({ t, kind: 'recovered' }),
    calibrate(): Calibration {
      const arr = cfg.cannons.map(() => new Array(M).fill(0));
      const snr = cfg.cannons.map(() => new Array(M).fill(0));
      for (let k = 0; k < N; k++) {
        const w = pulseWindows(k, PHYS.calibrationEnergy, PHYS.calibrationReps, 900_000 + k, record);
        for (let r = 0; r < PHYS.calibrationReps; r++) {
          chargeAir(PHYS.calibrationEnergy, true);
          ev({ t: t + (k * PHYS.calibrationReps + r) * 0.1, kind: 'fire', cannon: k, energy: PHYS.calibrationEnergy, purpose: 'calibrate' });
        }
        arr[k] = w.arrivals;
        snr[k] = w.snr;
        ev({ t: t + k * PHYS.calibrationReps * 0.1, kind: 'waves', cannon: k, arrivals: w.arrivals, snr: w.snr, waveforms: w.waveforms, t0: w.t0, fs: FS / 2 });
      }
      return fitCalibration(arr, snr, tb.dCS);
    },
    localize(cal, prior) {
      let est: Estimate;
      const key = step * 16 + pulseSeq++;
      if (cfg.excitation === 'passive') {
        // listen to arch acoustic emission: unknown emission time, TDOA across sensors
        const rn = rngFor(cfg.seed, STREAM.noise, key, 7777);
        const src = arches.find((a) => a.formed && a.state !== 'free') ?? arches[0];
        const ai = arches.indexOf(src);
        const tEmit = 1.5e-3 + 2e-3 * rn(); // unknown to the controller
        const arrivals = cfg.sensors.map((_, s) => {
          const d = dArchS[ai][s];
          const x = new Float32Array(WIN * 2);
          const amp = src && src.formed && src.state !== 'free' ? sGain[s] * pulseAmp(d, 0.3, W.atten) : 0;
          addPulse(x, tEmit + d / vAt(t) + sOff[s] + W.jitter * gauss(rn), amp, pulseSigma(d, W.dispersion));
          addNoise(x, W.noise, rn);
          const m = measureArrival(x, 0.5e-3, (WIN * 2) / FS - 0.5e-3, pulseSigma(d, W.dispersion));
          return m.snr >= SNR_GATE && (!cal || cal.alive[s]) ? m.t : NaN;
        });
        est = localizeTdoa(arrivals, tb.dGS, cal ? cal.v : vNom, cal ? cal.sensorOffset : new Array(M).fill(0), nearXYZ, prior);
      } else {
        const delta = cfg.cannons.map(() => new Array(M).fill(NaN));
        for (let k = 0; k < N; k++) {
          const w = pulseWindows(k, PHYS.interrogationEnergy, PHYS.interrogationReps, key, record && k === 0);
          for (let r = 0; r < PHYS.interrogationReps; r++) {
            chargeAir(PHYS.interrogationEnergy, false);
            ev({ t: t + (k * PHYS.interrogationReps + r) * 0.03, kind: 'fire', cannon: k, energy: PHYS.interrogationEnergy, purpose: 'interrogate' });
          }
          if (k === 0) ev({ t, kind: 'waves', cannon: k, arrivals: w.arrivals, snr: w.snr, waveforms: w.waveforms, t0: w.t0, fs: FS / 2 });
          for (let s = 0; s < M; s++) {
            if (w.snr[s] < SNR_GATE) continue;
            if (cal) {
              if (!cal.alive[s] || !Number.isFinite(cal.baseline[k][s])) continue;
              delta[k][s] = w.arrivals[s] - cal.baseline[k][s];
            } else delta[k][s] = w.arrivals[s] - tb.dCS[k][s] / vNom;
          }
        }
        est = localizeDelays(delta, tb, W.blockWidth, nearXYZ, prior);
      }
      if (!firstEst) firstEst = est;
      ev({
        t,
        kind: 'estimate',
        point: gridPoint(h, est.map),
        confidence: est.confidence,
        map: record ? Array.from(est.posterior, (x) => Math.round(x * 1e6) / 1e6) : [],
        sensorsUsed: est.used,
        evidence: est.evidence,
      });
      return est;
    },
    expectedBreak(post, k, energy) {
      let e = 0;
      for (let g = 0; g < GRID_N; g++) if (post[g] > 1e-6) e += post[g] * breakProb(tb.dGC[g * N + k], energy, 'full');
      return e;
    },
    nearestCannon(g) {
      let best = 0;
      for (let k = 1; k < N; k++) if (tb.dGC[g * N + k] < tb.dGC[g * N + best]) best = k;
      return best;
    },
    failedShotPrior(post, shots) {
      const out = new Float64Array(GRID_N);
      for (let g = 0; g < GRID_N; g++) {
        let keep = 1;
        for (const { k, e } of shots) keep *= 1 - breakProb(tb.dGC[g * N + k], e, 'full');
        out[g] = (post[g] + 0.3 / GRID_N) * keep; // mix in a little uniform: don't over-trust a sharp but wrong posterior
      }
      return out;
    },
  };

  const gen = makeController(controller, plant, opts.timerInterval ?? 4);
  let wakeAt = 0;
  let recoverStart = -1;
  let clearedAt = -1;

  for (step = 0; step < steps; step++) {
    t = step * dt;
    pulseSeq = 0;
    if (t >= cfg.onset)
      for (const a of arches)
        if (!a.formed) {
          a.formed = true;
          a.state = a.initial;
        }
    if (real)
      arches.forEach((a, ai) => {
        if (a.state === 'free' && t >= a.reformAt) {
          a.state = 'full';
          a.reformAt = Infinity;
          a.reforms++;
          ev({ t, kind: 'caption', text: `Arch ${ai + 1} re-formed at the same spot.` });
        }
      });
    const trueFlow = arches.reduce((f, a) => f * (!a.formed || a.state === 'free' ? 1 : a.state === 'partial' ? 0.4 : 0), 1);
    flow += ((trueFlow - flow) * dt) / PHYS.flowTau;
    if (real) {
      lcF += ((flow - lcF) * dt) / REAL.lcLag;
      let shock = 0;
      for (const sh of shocks) if (t >= sh.t) shock += sh.s * REAL.lcShock * Math.exp(-(t - sh.t) / REAL.lcShockTau);
      flowMeas =
        lcF + REAL.lcNoise * gauss(rngFor(cfg.seed, STREAM.loadcell, step)) + REAL.lcDrift * Math.sin((2 * Math.PI * t) / 45 + lcPhase) + shock;
    } else flowMeas = flow + PHYS.loadcellNoise * gauss(rngFor(cfg.seed, STREAM.loadcell, step));
    lowFor = flowMeas < PHYS.detectLevel ? lowFor + dt : 0;
    // shared air header refills one empty tank per rechargeTime, split across tanks that need it
    const needing = tank.filter((p) => p < 1).length;
    if (needing) for (let k = 0; k < N; k++) if (tank[k] < 1) tank[k] = Math.min(1, tank[k] + dt / PHYS.rechargeTime / needing);

    if (t >= wakeAt) {
      const r = gen.next();
      wakeAt = r.done ? Infinity : t + Math.max(dt, r.value as number) - 1e-9;
    }

    // time to clear: start of the first sustained (recoverHold) stretch above recoverLevel after onset
    if (t >= cfg.onset && clearedAt < 0 && arches.length) {
      if (flow > PHYS.recoverLevel && trueFlow > 0.99) {
        if (recoverStart < 0) recoverStart = t;
        if (t - recoverStart >= PHYS.recoverHold) clearedAt = recoverStart;
      } else recoverStart = -1;
    }

    if (trace) {
      trace.flow.push(flow);
      trace.flowMeas.push(flowMeas);
      trace.air.push(air);
      arches.forEach((a, i) => trace.arch[i].push(!a.formed ? -1 : a.state === 'free' ? 0 : a.state === 'partial' ? 1 : 2));
      tank.forEach((p, k) => trace.tank[k].push(p));
    }
  }

  const fe = firstEst as Estimate | null;
  const metrics: Metrics = {
    recovered: clearedAt >= 0,
    timeToClear: clearedAt >= 0 ? clearedAt - cfg.onset : cfg.duration - cfg.onset,
    firings,
    air,
    airCalibration: airCal,
    locError: fe && arches.length ? geodesic(h, gridPoint(h, fe.map), arches[0].at) : NaN,
  };
  return { controller, config: cfg, waveSpeed: v, events, trace, metrics };
}

export type { WallPoint };
