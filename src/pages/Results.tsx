import { useEffect, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { useApp } from '../store';
import { PRESETS, presetById } from '../sim/presets';
import { CONTROLLERS } from '../sim/controllers';
import { navigate } from '../router';
import { runBatch, type BatchResult } from '../worker/client';
import { loadBatch, saveBatch } from '../lib/batchStore';
import { caption, fmt, pct } from '../lib/format';
import { failureVerdict, summaryParagraphs } from '../lib/summary';
import { useRunner } from '../lib/useRunner';
import { TtcDistribution } from '../components/charts/TtcDistribution';
import { Legend, Panel, Progress, btn, btnPrimary } from '../components/charts/ui';

const ALL = CONTROLLERS.map((c) => c.id);
const fade = (i: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay: i * 0.06, ease: [0.25, 1, 0.5, 1] as const } });

function Tile({ k, v, u, note }: { k: string; v: string; u: string; note?: string }) {
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-900 p-4">
      <p className="font-mono text-[11px] uppercase tracking-wider text-ink-500">{k}</p>
      <p className="num mt-2 text-3xl text-ink-100">
        {v} <span className="text-sm text-ink-300">{u}</span>
      </p>
      {note && <p className="mt-1 text-xs text-ink-500">{note}</p>}
    </div>
  );
}

export default function Results() {
  const { latestBatch, setBatch, seed } = useApp();
  const main = useRunner();
  const fail = useRunner();
  const [failBatch, setFailBatch] = useState<BatchResult | null>(null);
  const [presetId, setPresetId] = useState('clean');

  useEffect(() => {
    const s = loadBatch();
    if (s) setPresetId(s.presetId);
    if (s && !useApp.getState().latestBatch) setBatch(s.batch);
  }, [setBatch]);

  const batch = latestBatch;
  const known = PRESETS.some((p) => p.id === presetId);
  const a = batch?.summary.find((s) => s.controller === 'archhound');

  const runDefault = () =>
    main.run(async (p) => {
      const b = await runBatch(presetById('clean').make(seed), ALL, 200, (d, t) => p(d / t));
      setPresetId('clean');
      setBatch(b);
      saveBatch('clean', b);
    });
  const runFail = () =>
    fail.run(async (p) => {
      setFailBatch(await runBatch(presetById('failure').make(seed), ALL, 200, (d, t) => p(d / t)));
    });

  const fs = failBatch && ['archhound', 'fireAll', 'timer'].map((id) => failBatch.summary.find((s) => s.controller === id)!);

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto max-w-5xl space-y-5 px-4 pb-24 pt-24 md:px-8">
        <motion.header {...fade(0)}>
          <p className="font-mono text-[11px] uppercase tracking-widest text-amber-400">Results</p>
          <h1 className="mt-1 text-3xl font-medium tracking-tight">What the batch says</h1>
          <p className="num mt-2 text-xs text-ink-500">{caption(batch?.trials ?? 200)}</p>
        </motion.header>

        {!batch ? (
          <motion.div {...fade(1)}>
            <Panel title="No batch yet" sub="Run a default batch here (clean wall, 200 trials, all five controllers), or open the Lab to configure one.">
              <div className="flex flex-wrap gap-3">
                <button className={btnPrimary} onClick={runDefault} disabled={main.running}>
                  {main.running ? 'Running…' : 'Run default batch'}
                </button>
                <button className={btn} onClick={() => navigate('/lab')}>
                  Open Lab
                </button>
              </div>
              <Progress value={main.progress} label="trials" />
              {main.error && <p className="mt-3 font-mono text-xs text-red-400">{main.error}</p>}
            </Panel>
          </motion.div>
        ) : (
          <>
            <motion.div {...fade(1)}>
              <Panel title="Summary">
                <div className="space-y-3 text-[15px] leading-relaxed text-ink-100">
                  {summaryParagraphs(batch, known ? presetById(presetId).name : 'Custom scenario').map((t, i) => (
                    <p key={i} className={i === 0 ? '' : 'text-ink-300'}>
                      {t}
                    </p>
                  ))}
                </div>
              </Panel>
            </motion.div>
            {a && (
              <motion.div {...fade(2)} className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Tile k="Median time to clear" v={fmt(a.ttcMedian)} u="s" note={`p90 ${fmt(a.ttcP90)} s`} />
                <Tile k="Recovery rate" v={pct(a.recoveryRate)} u="" note={`${batch.trials} trials`} />
                <Tile k="Operating air" v={fmt(a.airMean, 2)} u="Nm³" note={`+ ${fmt(a.airCalibration, 1)} Nm³ one-off calibration`} />
                <Tile k="Localization error" v={fmt(a.locErrorMedian, 2)} u="m" note="median, first estimate" />
              </motion.div>
            )}
            <motion.div {...fade(3)} className="space-y-3">
              <Legend items={CONTROLLERS.filter((c) => batch.summary.some((s) => s.controller === c.id)).map((c) => ({ id: c.id, label: c.label }))} />
              <TtcDistribution rows={batch.rows} summary={batch.summary} n={batch.trials} />
              <button className={btn} onClick={() => navigate('/lab')}>
                Open Lab for all charts, sweeps and exports
              </button>
            </motion.div>
          </>
        )}

        <motion.div {...fade(4)}>
          <section className="rounded-lg border border-amber-600/60 bg-ink-900 p-4 md:p-5" aria-labelledby="limit">
            <h2 id="limit" className="text-base font-medium text-amber-400">
              Known limitation: sensor failure + heavy noise
            </h2>
            <p className="mt-2 text-sm text-ink-300">
              With two of six sensors dead and very high noise, the wall signals are too weak to confirm or locate the arch, so ArchHound falls back to the slower load-cell rule and has to guess which cannon to fire, while detect-then-fire-all needs no localization.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className={btn} onClick={runFail} disabled={fail.running}>
                {fail.running ? 'Running…' : failBatch ? 'Re-run failure batch' : 'Run this preset (200 trials)'}
              </button>
              <span className="num text-[11px] text-ink-500">seed {seed} · all five controllers</span>
            </div>
            <Progress value={fail.progress} label="failure preset" />
            {fail.error && <p className="mt-3 font-mono text-xs text-red-400">{fail.error}</p>}
            {fs && failBatch && (
              <div className="mt-4">
                <div className="overflow-x-auto rounded-md border border-ink-700">
                  <table className="w-full min-w-[480px] font-mono text-xs">
                    <thead>
                      <tr className="border-b border-ink-700 text-left text-ink-300">
                        <th className="px-3 py-2 font-medium">controller</th>
                        <th className="px-3 py-2 text-right font-medium">median TTC s</th>
                        <th className="px-3 py-2 text-right font-medium">mean TTC s</th>
                        <th className="px-3 py-2 text-right font-medium">recovery %</th>
                        <th className="px-3 py-2 text-right font-medium">op. air Nm³</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fs.map((s) => (
                        <tr key={s.controller} className="border-b border-ink-800 last:border-0">
                          <td className="px-3 py-2">
                            <span className="mr-2 inline-block h-2 w-2 rounded-sm" style={{ background: `var(--c-${s.controller})` }} />
                            {CONTROLLERS.find((c) => c.id === s.controller)?.short}
                          </td>
                          <td className="num px-3 py-2 text-right">{fmt(s.ttcMedian, 2)}</td>
                          <td className="num px-3 py-2 text-right">{fmt(s.ttcMean, 2)}</td>
                          <td className="num px-3 py-2 text-right">{fmt(s.recoveryRate * 100, 1)}</td>
                          <td className="num px-3 py-2 text-right">{fmt(s.airMean, 3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-sm text-ink-100">{failureVerdict(failBatch)}</p>
                <p className="num mt-1 text-[11px] text-ink-500">{caption(failBatch.trials)}</p>
              </div>
            )}
          </section>
        </motion.div>

        <motion.div {...fade(5)}>
          <Panel title="Method">
            <ul className="list-disc space-y-2 pl-5 text-sm text-ink-300">
              <li>Reduced-order model, not DEM or FEM: flexural wave propagation on the hopper wall with a blockage that adds delay and damping to nearby paths, first-order hopper discharge, and a probabilistic arch-break model per cannon shot.</li>
              <li>Every trial re-seeds the scenario and randomizes the arch position and the noise level (0.75 to 1.25 times the preset). All controllers see identical trials and random streams.</li>
              <li>All controllers share the same load-cell detection rule (flow below 60% for 1 s). The fixed-timer interval is grid-searched on separate tuning seeds that are disjoint from the evaluation seeds.</li>
              <li>Time to clear: blockage onset to the start of sustained recovery (flow above 80% for 3 s); trials that never recover are censored at run end.</li>
              <li>Air: operating air, including interrogation pulses, per blockage. Calibration air is a one-off commissioning cost and is reported separately.</li>
              <li>Localization error: geodesic distance on the wall from the first estimate to the true arch, only for controllers that localize.</li>
            </ul>
          </Panel>
        </motion.div>
      </main>
    </MotionConfig>
  );
}
