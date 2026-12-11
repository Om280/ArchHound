import { useEffect, useMemo, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ArrowRight, Loader2, Play } from 'lucide-react';
import { useApp } from '../store';
import { PRESETS, presetById } from '../sim/presets';
import { CONTROLLERS } from '../sim/controllers';
import { navigate } from '../router';
import { runBatch } from '../worker/client';
import { loadBatch, saveBatch } from '../lib/batchStore';
import { caption, fmt, modeLabel, pct } from '../lib/format';
import { summaryModel } from '../lib/summary';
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
  const mode = batch ? batchReal : !!config.realism;

  const runDefault = () =>
    main.run(async (p) => {
      const b = await runBatch({ ...presetById('clean').make(seed), realism: !!config.realism }, ALL, 200, (d, t) => p(d / t));
      setPresetId('clean');
      setBatch(b);
      saveBatch('clean', b);
    });

  return (
    <MotionConfig reducedMotion="user">
      <main className="container-page flex flex-col gap-8 pb-24 pt-24">
        <motion.header {...fade(0)}>
          <h1 className="text-3xl font-medium tracking-tight text-balance">Results</h1>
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
