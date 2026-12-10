import { useEffect, useMemo, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { useApp } from '../store';
import { PRESETS, presetById } from '../sim/presets';
import { CONTROLLERS } from '../sim/controllers';
import { SWEEPS, applySweep, type SweepParam } from '../sim/batch';
import type { ControllerId } from '../sim/types';
import { runBatch, type BatchResult } from '../worker/client';
import { loadBatch, saveBatch } from '../lib/batchStore';
import { downloadCSV } from '../lib/export';
import { caption, fmt } from '../lib/format';
import { useRunner } from '../lib/useRunner';
import { ComparisonCharts, exportBatchCSV } from '../components/charts/ComparisonCharts';
import { SummaryTable } from '../components/charts/SummaryTable';
import { SweepChart, type Metric, type SweepPoint } from '../components/charts/SweepChart';
import { Legend, Panel, Progress, btn, btnPrimary, field } from '../components/charts/ui';

const ALL = CONTROLLERS.map((c) => c.id);
const METRICS: Record<string, Metric> = {
  ttcMean: { label: 'Mean time to clear', unit: 's', get: (s) => s.ttcMean, d: 2 },
  recoveryRate: { label: 'Recovery rate', unit: '%', get: (s) => s.recoveryRate * 100, d: 1 },
  locErrorMean: { label: 'Localization error', unit: 'm', get: (s) => s.locErrorMean, d: 2 },
  airMean: { label: 'Operating air', unit: 'Nm³', get: (s) => s.airMean, d: 3 },
};
const X_LABEL: Record<SweepParam, string> = { noise: 'Sensor noise (amplitude)', sensors: 'Number of sensors', calibration: 'Calibration', fill: 'Fill level (fraction)' };

interface SweepRun {
  param: SweepParam;
  trials: number;
  controllers: ControllerId[];
  points: SweepPoint[];
}

const fade = (i: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay: i * 0.06, ease: [0.25, 1, 0.5, 1] as const } });

export default function Lab() {
  const { presetId, seed, setPreset, setSeed, latestBatch, setBatch } = useApp();
  const [trials, setTrials] = useState(200);
  const [ctrls, setCtrls] = useState<ControllerId[]>(ALL);
  const batchRun = useRunner();
  const sweepRun = useRunner();
  const [sweepParam, setSweepParam] = useState<SweepParam>('noise');
  const [sweepTrials, setSweepTrials] = useState(40);
  const [metricKey, setMetricKey] = useState('ttcMean');
  const [sweeps, setSweeps] = useState<Partial<Record<SweepParam, SweepRun>>>({});

  // restore the last batch after a reload
  useEffect(() => {
    if (!useApp.getState().latestBatch) {
      const s = loadBatch();
      if (s) setBatch(s.batch);
    }
  }, [setBatch]);

  const batch: BatchResult | null = latestBatch;
  const ordered = useMemo(() => ALL.filter((c) => ctrls.includes(c)), [ctrls]);
  const toggle = (c: ControllerId) => setCtrls((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));

  const runMain = () =>
    batchRun.run(async (p) => {
      const b = await runBatch(presetById(presetId).make(seed), ordered, trials, (d, t) => p(d / t));
      setBatch(b);
      saveBatch(presetId, b);
    });

  const runSweep = () =>
    sweepRun.run(async (p) => {
      const cfg = presetById(presetId).make(seed);
      const param = sweepParam;
      const use: ControllerId[] = param === 'calibration' ? ['archhound', 'ablation'] : ordered;
      const values = param === 'calibration' ? [1] : SWEEPS[param].values;
      const points: SweepPoint[] = [];
      for (let i = 0; i < values.length; i++) {
        const b = await runBatch(applySweep(cfg, param, values[i]), use, sweepTrials, (d, t) => p((i + d / t) / values.length));
        points.push({ v: values[i], summary: b.summary });
      }
      setSweeps((s) => ({ ...s, [param]: { param, trials: sweepTrials, controllers: use, points } }));
    });

  const sw = sweeps[sweepParam];
  const sweepCSV = (r: SweepRun) =>
    downloadCSV(
      `archhound-sweep-${r.param}.csv`,
      r.points.flatMap((p) => p.summary.map((s) => ({ param: r.param, value: p.v, trials: r.trials, ...s }))),
    );

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto max-w-7xl space-y-5 px-4 pb-24 pt-24 md:px-8">
        <motion.header {...fade(0)}>
          <p className="font-mono text-[11px] uppercase tracking-widest text-amber-400">Lab</p>
          <h1 className="mt-1 text-3xl font-medium tracking-tight">Monte Carlo batches and sweeps</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-300">
            Every trial re-seeds noise and moves the arch to a new wall position. All controllers see identical trials. <span className="num">{caption(batch?.trials ?? trials)}</span>
          </p>
        </motion.header>

        <motion.div {...fade(1)}>
          <Panel title="Batch runner">
            <div className="grid gap-4 md:grid-cols-[1fr_auto_auto]">
              <label className="block font-mono text-[11px] text-ink-300">
                Preset
                <select className={`${field} mt-1 block w-full`} value={presetId} onChange={(e) => setPreset(e.target.value)}>
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-mono text-[11px] text-ink-300">
                Seed
                <input className={`${field} mt-1 block w-28`} type="number" min={1} value={seed} onChange={(e) => setSeed(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
              </label>
              <label className="block font-mono text-[11px] text-ink-300">
                Trials
                <input className={`${field} mt-1 block w-28`} type="number" min={10} max={2000} step={10} value={trials} onChange={(e) => setTrials(Math.max(10, Math.min(2000, Math.floor(Number(e.target.value)) || 200)))} />
              </label>
            </div>
            <p className="mt-2 text-xs text-ink-500">{presetById(presetId).blurb}</p>
            <fieldset className="mt-4">
              <legend className="mb-2 font-mono text-[11px] text-ink-300">Controllers</legend>
              <div className="flex flex-wrap gap-2">
                {CONTROLLERS.map((c) => (
                  <label key={c.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors ${ctrls.includes(c.id) ? 'border-ink-500 bg-ink-800 text-ink-100' : 'border-ink-700 text-ink-500'}`}>
                    <input type="checkbox" className="sr-only" checked={ctrls.includes(c.id)} onChange={() => toggle(c.id)} />
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: `var(--c-${c.id})`, opacity: ctrls.includes(c.id) ? 1 : 0.35 }} />
                    {c.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button className={btnPrimary} onClick={runMain} disabled={batchRun.running || !ordered.length}>
                {batchRun.running ? 'Running…' : 'Run batch'}
              </button>
              {batch && <span className="num text-xs text-ink-300">Timer interval tuned on separate seeds: {ordered.includes('timer') || batch.summary.some((s) => s.controller === 'timer') ? `${fmt(batch.timerInterval, 1)} s` : 'n/a'}</span>}
            </div>
            <Progress value={batchRun.progress} label={batch && batchRun.progress === 0 ? 'tuning timer interval' : 'trials'} />
            {batchRun.error && <p className="mt-3 font-mono text-xs text-red-400">{batchRun.error}</p>}
          </Panel>
        </motion.div>

        {batch ? (
          <motion.div {...fade(2)} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Legend items={CONTROLLERS.filter((c) => batch.summary.some((s) => s.controller === c.id)).map((c) => ({ id: c.id, label: c.label }))} />
              <button className={btn} onClick={() => exportBatchCSV(batch)}>
                Export CSV (trials + summary)
              </button>
            </div>
            <ComparisonCharts batch={batch} />
            <Panel title="Summary table" sub="Click a column header to sort. Time to clear is censored at run end for trials that never recovered.">
              <SummaryTable summary={batch.summary} />
            </Panel>
          </motion.div>
        ) : (
          <p className="py-10 text-center font-mono text-xs text-ink-500">No batch yet. Pick a preset and run one.</p>
        )}

        <motion.div {...fade(3)}>
          <Panel title="Sweeps" sub="One parameter varies; each value runs its own smaller batch on the selected preset and seed.">
            <div className="flex flex-wrap items-end gap-3">
              <label className="block font-mono text-[11px] text-ink-300">
                Parameter
                <select className={`${field} mt-1 block`} value={sweepParam} onChange={(e) => setSweepParam(e.target.value as SweepParam)}>
                  {(Object.keys(SWEEPS) as SweepParam[]).map((k) => (
                    <option key={k} value={k}>
                      {SWEEPS[k].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-mono text-[11px] text-ink-300">
                Trials per value
                <input className={`${field} mt-1 block w-28`} type="number" min={10} max={500} step={10} value={sweepTrials} onChange={(e) => setSweepTrials(Math.max(10, Math.min(500, Math.floor(Number(e.target.value)) || 40)))} />
              </label>
              <label className="block font-mono text-[11px] text-ink-300">
                Metric
                <select className={`${field} mt-1 block`} value={metricKey} onChange={(e) => setMetricKey(e.target.value)}>
                  {Object.entries(METRICS).map(([k, m]) => (
                    <option key={k} value={k}>
                      {m.label} ({m.unit})
                    </option>
                  ))}
                </select>
              </label>
              <button className={btnPrimary} onClick={runSweep} disabled={sweepRun.running || (sweepParam !== 'calibration' && !ordered.length)}>
                {sweepRun.running ? 'Running…' : 'Run sweep'}
              </button>
            </div>
            <p className="mt-3 text-xs text-ink-500">
              {sweepParam === 'calibration' ? 'Compares ArchHound (calibrated) against ArchHound without calibration.' : `Values: ${SWEEPS[sweepParam].values.join(', ')} (${SWEEPS[sweepParam].unit}). Uses the controllers selected above.`}
            </p>
            <Progress value={sweepRun.progress} label="sweep" />
            {sweepRun.error && <p className="mt-3 font-mono text-xs text-red-400">{sweepRun.error}</p>}
            {sw && (
              <div className="mt-5 space-y-3">
                {sw.param !== 'calibration' && <Legend items={sw.controllers.map((c) => ({ id: c, label: CONTROLLERS.find((k) => k.id === c)!.label }))} />}
                <SweepChart points={sw.points} controllers={sw.controllers} metric={METRICS[metricKey]} xLabel={X_LABEL[sw.param]} calibration={sw.param === 'calibration'} n={sw.trials} onCSV={() => sweepCSV(sw)} file={`sweep-${sw.param}-${metricKey}`} />
              </div>
            )}
          </Panel>
        </motion.div>
      </main>
    </MotionConfig>
  );
}
