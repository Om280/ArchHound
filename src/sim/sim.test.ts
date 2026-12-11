import { describe, expect, it } from 'vitest';
import { fitCalibration } from './calibration';
import { geodesic, gridPoint } from './geometry';
import { localizeDelays } from './localize';
import { baseConfig, PRESETS } from './presets';
import { tablesFor, runScenario, waveSpeed } from './run';
import { runTrials, summarize } from './batch';
import { addPulse, measureArrival, WIN, FS, pulseSigma } from './waves';

describe('wave measurement', () => {
  it('matched filter recovers a clean arrival to well under a sample', () => {
    const x = new Float32Array(WIN);
    addPulse(x, 2.3456e-3, 1, pulseSigma(2, 4));
    const m = measureArrival(x, 1e-3, 4e-3, pulseSigma(2, 4));
    expect(Math.abs(m.t - 2.3456e-3)).toBeLessThan(0.3 / FS);
  });
});

describe('calibration', () => {
  it('recovers wave speed and sensor offsets from noiseless arrivals', () => {
    const cfg = baseConfig(1);
    const tb = tablesFor(cfg);
    const v = 2100;
    const so = [0.1, -0.05, 0.02, 0, 0.07, -0.03].map((x) => x * 1e-3);
    const co = [0.03, -0.01, -0.04, 0.02].map((x) => x * 1e-3);
    const arr = tb.dCS.map((row, k) => row.map((d, s) => d / v + so[s] + co[k]));
    const snr = arr.map((r) => r.map(() => 50));
    const cal = fitCalibration(arr, snr, tb.dCS);
    expect(cal.v).toBeCloseTo(v, 3);
    // offsets are identifiable up to the gauge (sum of cannon offsets = 0): compare pairwise sums
    for (let k = 0; k < 4; k++) for (let s = 0; s < 6; s++) expect(cal.sensorOffset[s] + cal.cannonOffset[k]).toBeCloseTo(so[s] + co[k], 9);
    expect(cal.rmsResidual).toBeLessThan(1e-9);
  });

  it('flags a dead sensor', () => {
    const cfg = baseConfig(1);
    const tb = tablesFor(cfg);
    const arr = tb.dCS.map((row) => row.map((d) => d / 2000));
    const snr = arr.map((r) => r.map((_, s) => (s === 2 ? 1 : 40)));
    expect(fitCalibration(arr, snr, tb.dCS).alive).toEqual([true, true, false, true, true, true]);
  });
});

describe('localization', () => {
  it('finds a noiseless blockage within grid resolution', () => {
    const cfg = baseConfig(1);
    const h = cfg.hopper;
    const tb = tablesFor(cfg);
    for (const g of [20 * 48 + 4, 22 * 48 + 30, 18 * 48 + 40]) {
      const truth = gridPoint(h, g);
      const delta = cfg.cannons.map((c, k) =>
        cfg.sensors.map((s, j) => {
          const e = geodesic(h, c, truth) + geodesic(h, truth, s.at) - tb.dCS[k][j];
          return 0.3e-3 * Math.exp(-Math.max(0, e) / cfg.wave.blockWidth);
        }),
      );
      const est = localizeDelays(delta, tb, cfg.wave.blockWidth, () => false);
      // grid cell is ~0.2 x 0.25 m; allow one cell
      expect(geodesic(h, gridPoint(h, est.map), truth)).toBeLessThan(0.35);
      // evidence scales with how many cannon->sensor paths pass near the blockage
      expect(est.evidence).toBeGreaterThan(5);
    }
  });

  it('reports no evidence when there is no blockage signature', () => {
    const cfg = baseConfig(1);
    const tb = tablesFor(cfg);
    const delta = cfg.cannons.map(() => cfg.sensors.map(() => 0.01e-3));
    expect(localizeDelays(delta, tb, cfg.wave.blockWidth, () => false).evidence).toBeLessThan(1);
  });
});

describe('simulation', () => {
  it('is deterministic for a seed', () => {
    const a = runScenario(baseConfig(42), 'archhound');
    const b = runScenario(baseConfig(42), 'archhound');
    expect(a.metrics).toEqual(b.metrics);
    expect(a.events.length).toBe(b.events.length);
  });

  it('gives every controller identical noise for the same pulse', () => {
    // The no-calibration ablation and the nominal controller both interrogate at the load-cell
    // detection step; their raw sensor waveforms for that pulse must be bit-identical.
    const a = runScenario(baseConfig(7), 'nominal');
    const b = runScenario(baseConfig(7), 'ablation');
    const wa = a.events.find((e) => e.kind === 'waves' && e.t >= 4);
    const wb = b.events.find((e) => e.kind === 'waves' && e.t >= 4);
    expect(wa && wb && wa.t === wb.t).toBe(true);
    expect(wa).toEqual(wb);
  });

  it('fill level lowers wave speed', () => {
    const c = baseConfig(1);
    expect(waveSpeed(c, 0.9)).toBeLessThan(waveSpeed(c, 0.1));
  });

  it('every controller clears the clean case most of the time', () => {
    const rows = runTrials(PRESETS[0].make(3), ['timer', 'fireAll', 'archhound'], 0, 12, 3);
    for (const s of summarize(rows, ['timer', 'fireAll', 'archhound'])) expect(s.recoveryRate).toBeGreaterThan(0.8);
  });

  it('realistic mode is deterministic, off by default, and does not change idealised results', () => {
    const a = runScenario(baseConfig(5), 'archhound').metrics;
    const b = runScenario({ ...baseConfig(5), realism: false }, 'archhound').metrics;
    expect(a).toEqual(b);
    const r1 = runScenario({ ...baseConfig(5), realism: true }, 'archhound');
    const r2 = runScenario({ ...baseConfig(5), realism: true }, 'archhound');
    expect(r1.metrics).toEqual(r2.metrics);
    expect(r1.events.length).toBe(r2.events.length);
    // the realistic load cell is visibly different from the idealised one
    const ideal = runScenario(baseConfig(5), 'timer').trace!.flowMeas;
    const real = runScenario({ ...baseConfig(5), realism: true }, 'timer').trace!.flowMeas;
    expect(real.some((x, i) => Math.abs(x - ideal[i]) > 0.05)).toBe(true);
  });
});
