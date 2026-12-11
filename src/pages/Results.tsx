import { useEffect, useMemo, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { AlertTriangle, ArrowRight, Loader2, Play, RefreshCw } from 'lucide-react';
import { useApp } from '../store';
import { PRESETS, presetById } from '../sim/presets';
import { CONTROLLERS } from '../sim/controllers';
import { navigate } from '../router';
import { runBatch, type BatchResult } from '../worker/client';
import { loadBatch, saveBatch } from '../lib/batchStore';
import { caption, fmt, modeLabel, pct } from '../lib/format';
import { failureVerdict, summaryModel } from '../lib/summary';
import { useRunner } from '../lib/useRunner';
import { TtcDistribution } from '../components/charts/TtcDistribution';
import { ErrorLine, Legend, Marker, ModeTag, Panel, Progress, btn, btnPrimary, icon, micro } from '../components/charts/ui';

const ALL = CONTROLLERS.map((c) => c.id);
const fade = (i: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay: i * 0.06, ease: [0.25, 1, 0.5, 1] as const } });

function Tile({ k, v, u, note }: { k: string; v: string; u: string; note?: string }) {
  return (
    <div className="flex h-full flex-col rounded-md border border-ink-700 bg-ink-900 p-4 shadow-card">
      <p className={micro}>{k}</p>
      <p className="num mt-3 text-3xl leading-none text-ink-100">
        {v}
        {u && <span className="ml-1 text-sm text-ink-300">{u}</span>}
      </p>
      {note && <p className="num mt-auto pt-3 text-2xs text-ink-500 text-pretty">{note}</p>}
    </div>
  );
}

const METHOD = [
  'Reduced-order model, not DEM or FEM: flexural wave propagation on the hopper wall with a blockage that adds delay and damping to nearby paths, first-order hopper discharge, and a probabilistic arch-break model per cannon shot.',
  'Every trial re-seeds the scenario and randomizes the arch position and the noise level (0.75 to 1.25 times the preset). All controllers see identical trials and random streams.',
  'All controllers share the same load-cell detection rule (flow below 60% for 1 s). The fixed-timer interval is grid-searched on separate tuning seeds that are disjoint from the evaluation seeds.',
  'Time to clear: blockage onset to the start of sustained recovery (flow above 80% for 3 s); trials that never recover are censored at run end.',
  'Air: operating air, including interrogation pulses, per blockage. Calibration air is a one-off commissioning cost and is reported separately.',
  'Localization error: geodesic distance on the wall from the first estimate to the true arch, only for controllers that localize.',
  'Modes: Idealised is the model behind every published number. Realistic adds non-ideal plant effects (correlated sensor noise and spikes, wave-speed drift, cannon and valve variation, varying arch cohesion with re-arching, a lagging load cell). The two are never mixed in one table or chart.',
];

export default function Results() {
  const { latestBatch, setBatch, seed, config } = useApp();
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
  const batchReal = !!batch?.config?.realism; // saved batches without the flag are idealised
  const known = PRESETS.some((p) => p.id === presetId);
  const a = batch?.summary.find((s) => s.controller === 'archhound');
  const model = useMemo(() => (batch ? summaryModel(batch, known ? presetById(presetId).name : 'Custom scenario') : null), [batch, known, presetId]);
  // the failure batch follows the mode of the batch on screen, so the two are never mixed
  const mode = batch ? batchReal : !!config.realism;

  const runDefault = () =>
    main.run(async (p) => {
      const b = await runBatch({ ...presetById('clean').make(seed), realism: !!config.realism }, ALL, 200, (d, t) => p(d / t));
      setPresetId('clean');
      setBatch(b);
      saveBatch('clean', b);
    });
  const runFail = () =>
    fail.run(async (p) => {
      setFailBatch(await runBatch({ ...presetById('failure').make(seed), realism: mode }, ALL, 200, (d, t) => p(d / t)));
    });

  const fs = failBatch && ['archhound', 'fireAll', 'timer'].map((id) => failBatch.summary.find((s) => s.controller === id)!).filter(Boolean);
  const failReal = !!failBatch?.config?.realism;
  const th = 'border-b border-ink-700 bg-ink-850 px-3 py-2.5 font-medium';
  const td = 'num border-b border-ink-700 px-3 py-2.5 text-right text-ink-100 group-last:border-b-0';

  return (
    <MotionConfig reducedMotion="user">
      <main className="container-page flex flex-col gap-8 pb-24 pt-24">
        <motion.header {...fade(0)}>
          <p className={`${micro} !text-amber-400`}>Results</p>
          <h1 className="mt-2 text-3xl font-medium tracking-tight text-balance">What the batch says</h1>
          <p className="num mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-500">
            <ModeTag realism={mode} />
            {caption(batch?.trials ?? 200, mode)}
          </p>
        </motion.header>

        {!batch ? (
          <motion.div {...fade(1)}>
            <Panel title="No batch yet" sub={`Run a default batch here (clean wall, 200 trials, all five controllers, ${modeLabel(mode)} mode), or open the Lab to configure one.`}>
              <div className="flex flex-wrap gap-3">
                <button className={btnPrimary} onClick={runDefault} disabled={main.running}>
                  {main.running ? <Loader2 {...icon} size={14} className="animate-spin" /> : <Play {...icon} size={14} />}
                  {main.running ? 'Running' : 'Run default batch'}
                </button>
                <button className={btn} onClick={() => navigate('/lab')}>
                  Open Lab
                  <ArrowRight {...icon} size={14} />
                </button>
              </div>
              <Progress value={main.progress} label={main.progress === 0 ? 'preparing' : 'trials'} />
              {main.error && <ErrorLine>{main.error}</ErrorLine>}
            </Panel>
          </motion.div>
        ) : (
          <>
            <motion.div {...fade(1)} className="grid items-stretch gap-6 lg:grid-cols-5">
              <Panel title="Summary" className="lg:col-span-3" action={<ModeTag realism={batchReal} />}>
                {model && (
                  <div className="flex max-w-[65ch] flex-col gap-4 text-[15px] leading-relaxed text-ink-100 text-pretty">
                    <p className="text-ink-300">{model.head}</p>
                    <p>{model.lead}</p>
                    <ul className="flex flex-col gap-3 text-sm text-ink-300">
                      {model.items.map((it) => (
                        <li key={it.id} className="flex items-start gap-3">
                          <Marker id={it.id} className="mt-1.5" />
                          <span>{it.text}</span>
                        </li>
                      ))}
                    </ul>
                    <p>{model.verdict}</p>
                    {model.realNote && <p className="rounded-md border border-amber-600/60 px-3 py-2 text-sm text-ink-300">{model.realNote}</p>}
                  </div>
                )}
              </Panel>
              {a && (
                <div className="grid grid-cols-2 gap-4 lg:col-span-2 lg:auto-rows-fr">
                  <Tile k="Median time to clear" v={fmt(a.ttcMedian)} u="s" note={`p90 ${fmt(a.ttcP90)} s`} />
                  <Tile k="Recovery rate" v={pct(a.recoveryRate)} u="" note={`${batch.trials} trials`} />
                  <Tile k="Operating air" v={fmt(a.airMean, 2)} u="Nm³" note={`+ ${fmt(a.airCalibration, 1)} Nm³ one-off calibration`} />
                  <Tile k="Localization error" v={fmt(a.locErrorMedian, 2)} u="m" note="median, first estimate" />
                </div>
              )}
            </motion.div>
            <motion.div {...fade(3)} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <Legend items={CONTROLLERS.filter((c) => batch.summary.some((s) => s.controller === c.id)).map((c) => ({ id: c.id, label: c.label }))} />
                <button className={btn} onClick={() => navigate('/lab')}>
                  Open Lab for all charts, sweeps and exports
                  <ArrowRight {...icon} size={14} />
                </button>
              </div>
              <TtcDistribution rows={batch.rows} summary={batch.summary} n={batch.trials} realism={batchReal} />
            </motion.div>
          </>
        )}

        <motion.div {...fade(4)}>
          <section className="rounded-lg border border-amber-600/60 bg-ink-900 p-4 shadow-card md:p-6" aria-labelledby="limit">
            <h2 id="limit" className="flex items-start gap-3 text-lg font-medium tracking-tight text-amber-400 text-balance">
              <AlertTriangle {...icon} size={20} className="mt-0.5 shrink-0" />
              Known limitation: sensor failure + heavy noise
            </h2>
            <p className="mt-3 max-w-[65ch] text-sm text-ink-300 text-pretty">
              With two of six sensors dead and very high noise, the wall signals are too weak to confirm or locate the arch, so ArchHound falls back to the slower load-cell rule and has to guess which cannon to fire, while detect-then-fire-all needs no localization.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <button className={btn} onClick={runFail} disabled={fail.running}>
                {fail.running ? <Loader2 {...icon} size={14} className="animate-spin" /> : failBatch ? <RefreshCw {...icon} size={14} /> : <Play {...icon} size={14} />}
                {fail.running ? 'Running' : failBatch ? 'Re-run failure batch' : 'Run this preset (200 trials)'}
              </button>
              <span className="num text-2xs text-ink-500">
                seed {seed} · all five controllers · {modeLabel(mode)}
              </span>
            </div>
            <Progress value={fail.progress} label={fail.progress === 0 ? 'preparing' : 'failure preset'} />
            {fail.error && <ErrorLine>{fail.error}</ErrorLine>}
            {fs && failBatch && (
              <div className="mt-6 flex flex-col gap-4">
                <div className="overflow-x-auto rounded-md border border-ink-700">
                  <table className="w-full min-w-[520px] border-separate border-spacing-0 font-mono text-xs">
                    <caption className="sr-only">Failure preset, {modeLabel(failReal)} mode</caption>
                    <thead>
                      <tr className="text-left text-ink-300">
                        <th scope="col" className={`${th} text-left`}>
                          Controller
                        </th>
                        <th scope="col" className={`${th} text-right`}>Median TTC s</th>
                        <th scope="col" className={`${th} text-right`}>Mean TTC s</th>
                        <th scope="col" className={`${th} text-right`}>Recovery %</th>
                        <th scope="col" className={`${th} text-right`}>Op. air Nm³</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fs.map((s) => (
                        <tr key={s.controller} className="group">
                          <th scope="row" className="whitespace-nowrap border-b border-ink-700 px-3 py-2.5 text-left font-medium text-ink-100 group-last:border-b-0">
                            <span className="inline-flex items-center gap-2">
                              <Marker id={s.controller} />
                              {CONTROLLERS.find((c) => c.id === s.controller)?.short}
                            </span>
                          </th>
                          <td className={td}>{fmt(s.ttcMedian, 2)}</td>
                          <td className={td}>{fmt(s.ttcMean, 2)}</td>
                          <td className={td}>{fmt(s.recoveryRate * 100, 1)}</td>
                          <td className={td}>{fmt(s.airMean, 3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="max-w-[65ch] text-sm text-ink-100 text-pretty">{failureVerdict(failBatch)}</p>
                <p className="num flex flex-wrap items-center gap-3 text-2xs text-ink-500">
                  <ModeTag realism={failReal} />
                  {caption(failBatch.trials, failReal)}
                </p>
              </div>
            )}
          </section>
        </motion.div>

        <motion.div {...fade(5)}>
          <Panel title="Method">
            <ol className="grid gap-x-12 gap-y-4 text-sm text-ink-300 md:grid-cols-2">
              {METHOD.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="num mt-0.5 w-5 shrink-0 text-2xs text-ink-500">{String(i + 1).padStart(2, '0')}</span>
                  <span className="max-w-[65ch] text-pretty">{t}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </motion.div>
      </main>
    </MotionConfig>
  );
}
