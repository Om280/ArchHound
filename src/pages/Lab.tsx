import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { BarChart3, Check, Info, Download, Play, Loader2 } from 'lucide-react';
import { useApp } from '../store';
import { PRESETS, presetById } from '../sim/presets';
import { CONTROLLERS } from '../sim/controllers';
import { SWEEPS, applySweep, type SweepParam } from '../sim/batch';
import type { ControllerId } from '../sim/types';
import { runBatch, type BatchResult } from '../worker/client';
import { loadBatch, saveBatch } from '../lib/batchStore';
import { downloadCSV } from '../lib/export';
import { caption, fmt, modeLabel, REALISTIC_NOTE } from '../lib/format';
import { useRunner } from '../lib/useRunner';
import { ComparisonCharts, exportBatchCSV } from '../components/charts/ComparisonCharts';
import { SummaryTable } from '../components/charts/SummaryTable';
import { SweepChart, type Metric, type SweepPoint } from '../components/charts/SweepChart';
import { ErrorLine, Legend, Marker, ModeTag, Panel, Progress, Segmented, btn, btnPrimary, field, icon, micro } from '../components/charts/ui';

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
  realism: boolean;
  points: SweepPoint[];
}

const fade = (i: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay: i * 0.06, ease: [0.25, 1, 0.5, 1] as const } });

const Field = ({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) => (
  <label className={`flex min-w-0 flex-col gap-2 ${className}`}>
    <span className={micro}>{label}</span>
    {children}
  </label>
);

export default function Lab() {
  const { presetId, seed, setPreset, setSeed, latestBatch, setBatch, config, editConfig } = useApp();
  const realism = !!config.realism;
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
  const batchReal = !!batch?.config?.realism; // saved batches without the flag are idealised
  const ordered = useMemo(() => ALL.filter((c) => ctrls.includes(c)), [ctrls]);
  const toggle = (c: ControllerId) => setCtrls((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const setMode = (m: 'ideal' | 'real') => editConfig((c) => void (c.realism = m === 'real'));
  const pickPreset = (id: string) => {
    setPreset(id); // rebuilds the config, so carry the mode over
    editConfig((c) => void (c.realism = realism));
  };

  const scenario = () => ({ ...presetById(presetId).make(seed), realism });

  const runMain = () =>
    batchRun.run(async (p) => {
      const b = await runBatch(scenario(), ordered, trials, (d, t) => p(d / t));
      setBatch(b);
      saveBatch(presetId, b);
    });

  const runSweep = () =>
    sweepRun.run(async (p) => {
      const cfg = scenario();
      const param = sweepParam;
      const use: ControllerId[] = param === 'calibration' ? ['archhound', 'ablation'] : ordered;
      const values = param === 'calibration' ? [1] : SWEEPS[param].values;
      const points: SweepPoint[] = [];
      for (let i = 0; i < values.length; i++) {
        const b = await runBatch(applySweep(cfg, param, values[i]), use, sweepTrials, (d, t) => p((i + d / t) / values.length));
        points.push({ v: values[i], summary: b.summary });
      }
      setSweeps((s) => ({ ...s, [param]: { param, trials: sweepTrials, controllers: use, realism: !!cfg.realism, points } }));
    });

  const sw = sweeps[sweepParam];
  const sweepCSV = (r: SweepRun) =>
    downloadCSV(
      `archhound-sweep-${r.param}-${modeLabel(r.realism).toLowerCase()}.csv`,
      r.points.flatMap((p) => p.summary.map((s) => ({ realism: modeLabel(r.realism), param: r.param, value: p.v, trials: r.trials, ...s }))),
    );

  return (
    <MotionConfig reducedMotion="user">
      <main className="container-page flex flex-col gap-8 pb-24 pt-24">
        <motion.header {...fade(0)}>
          <p className={`${micro} !text-amber-400`}>Lab</p>
          <h1 className="mt-2 text-3xl font-medium tracking-tight text-balance">Monte Carlo batches and sweeps</h1>
          <p className="mt-3 max-w-[65ch] text-sm text-ink-300 text-pretty">
            Every trial re-seeds noise and moves the arch to a new wall position. All controllers see identical trials.{' '}
            <span className="num text-ink-500">{caption(batch?.trials ?? trials, batch ? batchReal : realism)}</span>
          </p>
        </motion.header>

        <motion.div {...fade(1)}>
          <Panel title="Batch runner" action={<ModeTag realism={realism} />}>
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Field label="Preset" className="col-span-2 lg:col-span-1">
                <select className={field} value={presetId} onChange={(e) => pickPreset(e.target.value)}>
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Seed">
                <input className={field} type="number" min={1} value={seed} onChange={(e) => setSeed(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
              </Field>
              <Field label="Trials">
                <input className={field} type="number" min={10} max={2000} step={10} value={trials} onChange={(e) => setTrials(Math.max(10, Math.min(2000, Math.floor(Number(e.target.value)) || 200)))} />
              </Field>
              <div className="col-span-2 flex flex-col gap-2 lg:col-span-1">
                <span className={micro}>Mode</span>
                <Segmented
                  label="Simulation mode"
                  value={realism ? 'real' : 'ideal'}
                  onChange={setMode}
                  options={[
                    { v: 'ideal', label: 'Idealised' },
                    { v: 'real', label: 'Realistic' },
                  ]}
                />
              </div>
            </div>
            <p className="mt-3 max-w-[65ch] text-xs text-ink-500 text-pretty">{presetById(presetId).blurb}</p>
            {realism && (
              <p className="mt-3 flex max-w-[65ch] items-start gap-2 text-xs text-ink-300 text-pretty">
                <Info {...icon} size={14} className="mt-px shrink-0 text-amber-400" />
                Realistic mode: non-ideal plant effects, results are not comparable to idealised results.
              </p>
            )}
            <fieldset className="mt-6 min-w-0">
              <legend className={`${micro} mb-2`}>Controllers</legend>
              <div className="flex flex-wrap gap-2">
                {CONTROLLERS.map((c) => {
                  const on = ctrls.includes(c.id);
                  return (
                    <label key={c.id} className={`flex h-9 cursor-pointer items-center gap-2 rounded-sm border px-3 font-mono text-xs transition-colors duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-400 ${on ? 'border-ink-500 bg-ink-800 text-ink-100' : 'border-ink-700 text-ink-500 hover:border-ink-500 hover:text-ink-300'}`}>
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(c.id)} />
                      <Marker id={c.id} className={on ? '' : 'opacity-40'} />
                      {c.label}
                      {on && <Check {...icon} size={14} className="text-ink-500" />}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-ink-700 pt-6">
              <button className={btnPrimary} onClick={runMain} disabled={batchRun.running || !ordered.length}>
                {batchRun.running ? <Loader2 {...icon} size={14} className="animate-spin" /> : <Play {...icon} size={14} />}
                {batchRun.running ? 'Running' : 'Run batch'}
              </button>
              {!ordered.length && <span className="text-xs text-ink-500">Select at least one controller.</span>}
              {batch && <span className="num text-xs text-ink-300">Timer interval tuned on separate seeds: {batch.summary.some((s) => s.controller === 'timer') ? `${fmt(batch.timerInterval, 1)} s` : 'n/a'}</span>}
            </div>
            <Progress value={batchRun.progress} label={batchRun.progress === 0 ? 'preparing' : 'trials'} />
            {batchRun.error && <ErrorLine>{batchRun.error}</ErrorLine>}
          </Panel>
        </motion.div>

        {batch ? (
          <motion.div {...fade(2)} className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <ModeTag realism={batchReal} />
                <Legend items={CONTROLLERS.filter((c) => batch.summary.some((s) => s.controller === c.id)).map((c) => ({ id: c.id, label: c.label }))} />
              </div>
              <button className={btn} onClick={() => exportBatchCSV(batch)}>
                <Download {...icon} size={14} />
                Export CSV (trials + summary)
              </button>
            </div>
            {batchReal && <p className="max-w-[65ch] text-sm text-ink-300 text-pretty">{REALISTIC_NOTE}</p>}
            <ComparisonCharts batch={batch} />
            <Panel title="Summary table" sub="Click a column header to sort. Time to clear is censored at run end for trials that never recovered." action={<ModeTag realism={batchReal} />}>
              <SummaryTable summary={batch.summary} mode={modeLabel(batchReal)} />
              <p className="num mt-4 text-2xs text-ink-500">{caption(batch.trials, batchReal)}</p>
            </Panel>
          </motion.div>
        ) : (
          <motion.div {...fade(2)} className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-ink-700 px-6 py-16 text-center">
            <BarChart3 {...icon} size={20} className="text-ink-500" />
            <p className="max-w-[40ch] text-sm text-ink-500 text-pretty">No batch yet. Pick a preset and run one to see the comparison charts and table.</p>
          </motion.div>
        )}

        <motion.div {...fade(3)}>
          <Panel title="Sweeps" sub="One parameter varies; each value runs its own smaller batch on the selected preset, seed and mode." action={<ModeTag realism={realism} />}>
            <div className="grid grid-cols-2 items-end gap-x-4 gap-y-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_auto]">
              <Field label="Parameter" className="col-span-2 lg:col-span-1">
                <select className={field} value={sweepParam} onChange={(e) => setSweepParam(e.target.value as SweepParam)}>
                  {(Object.keys(SWEEPS) as SweepParam[]).map((k) => (
                    <option key={k} value={k}>
                      {SWEEPS[k].label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Trials per value">
                <input className={field} type="number" min={10} max={500} step={10} value={sweepTrials} onChange={(e) => setSweepTrials(Math.max(10, Math.min(500, Math.floor(Number(e.target.value)) || 40)))} />
              </Field>
              <Field label="Metric">
                <select className={field} value={metricKey} onChange={(e) => setMetricKey(e.target.value)}>
                  {Object.entries(METRICS).map(([k, m]) => (
                    <option key={k} value={k}>
                      {m.label} ({m.unit})
                    </option>
                  ))}
                </select>
              </Field>
              <button className={`${btnPrimary} col-span-2 lg:col-span-1`} onClick={runSweep} disabled={sweepRun.running || (sweepParam !== 'calibration' && !ordered.length)}>
                {sweepRun.running ? <Loader2 {...icon} size={14} className="animate-spin" /> : <Play {...icon} size={14} />}
                {sweepRun.running ? 'Running' : 'Run sweep'}
              </button>
            </div>
            <p className="mt-4 max-w-[65ch] text-xs text-ink-500 text-pretty">
              {sweepParam === 'calibration' ? 'Compares ArchHound (calibrated) against ArchHound without calibration.' : `Values: ${SWEEPS[sweepParam].values.join(', ')} (${SWEEPS[sweepParam].unit}). Uses the controllers selected above.`}
            </p>
            <Progress value={sweepRun.progress} label="sweep" />
            {sweepRun.error && <ErrorLine>{sweepRun.error}</ErrorLine>}
            {sw && (
              <div className="mt-6 flex flex-col gap-4 border-t border-ink-700 pt-6">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <ModeTag realism={sw.realism} />
                  {sw.param !== 'calibration' && <Legend items={sw.controllers.map((c) => ({ id: c, label: CONTROLLERS.find((k) => k.id === c)!.label }))} />}
                </div>
                <SweepChart points={sw.points} controllers={sw.controllers} metric={METRICS[metricKey]} xLabel={X_LABEL[sw.param]} calibration={sw.param === 'calibration'} n={sw.trials} realism={sw.realism} onCSV={() => sweepCSV(sw)} file={`sweep-${sw.param}-${metricKey}`} />
              </div>
            )}
          </Panel>
        </motion.div>
      </main>
    </MotionConfig>
  );
}
