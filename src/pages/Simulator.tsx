import { Check, Compass, Factory, Info, Keyboard, Share2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DemoOverlay } from '../components/sim/Demo';
import { useMedia, useReducedMotion, useRuns } from '../components/sim/hooks';
import { Pane } from '../components/sim/Pane';
import { applySharedEdits, ModelInfo, ScenarioPanel, shareLink, toggleRealism } from '../components/sim/ScenarioPanel';
import { jumpEvent, stepFrame, togglePlay, Transport } from '../components/sim/Transport';
import { WaveformPanel } from '../components/sim/WaveformPanel';
import { seek, SPEEDS, useClock } from '../scene/clock';
import { presetById, PRESETS } from '../sim/presets';
import type { ControllerId, ScenarioConfig, WallPoint } from '../sim/types';
import { useApp } from '../store';

applySharedEdits(); // a shared link may carry scenario edits on top of preset + seed

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['← / →', 'Step one frame (50 ms)'],
  ['Shift + ← / →', 'Previous / next event'],
  ['1 – 5', 'Presets'],
  ['+ / −', 'Playback speed'],
  ['R', 'Restart'],
  ['V', 'Idealised / Realistic model'],
  ['G', 'Guided demo'],
  ['?', 'This sheet'],
  ['Click wall', 'Move blockage (Shift: add a second)'],
];

export default function Simulator() {
  const { config, compare, presetId, seed, editConfig, setPreset, setSeed, setCompare } = useApp();
  const mobile = useMedia('(max-width: 767px)');
  const reduced = useReducedMotion();
  const shown = mobile ? compare.slice(0, 2) : compare;
  const { runs, loading, timerInterval, error } = useRuns(config, shown);
  const [sel, setSel] = useState<ControllerId>('archhound');
  const selected = shown.includes(sel) ? sel : shown.includes('archhound') ? 'archhound' : shown[0];
  const [sheet, setSheet] = useState(false);
  const [demo, setDemo] = useState(false);
  const [copied, setCopied] = useState(false);
  const share = async () => {
    if (await shareLink()) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const saved = useRef<{ presetId: string; seed: number; compare: ControllerId[]; config: ScenarioConfig } | null>(null);

  const startDemo = useCallback(() => {
    if (saved.current) return;
    saved.current = { presetId, seed, compare, config };
    setPreset('clean');
    setSeed(1);
    setCompare(['archhound']);
    setDemo(true);
  }, [presetId, seed, compare, config, setPreset, setSeed, setCompare]);

  // the landing page's "Watch the guided demo" link carries demo=1
  useEffect(() => {
    if (new URLSearchParams(location.hash.split('?')[1]).get('demo') === '1') startDemo();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  const exitDemo = useCallback(() => {
    const s = saved.current;
    saved.current = null;
    setDemo(false);
    useClock.getState().setSpeed(1);
    if (!s) return;
    setPreset(s.presetId);
    setSeed(s.seed);
    setCompare(s.compare);
    editConfig((c) => void Object.assign(c, structuredClone(s.config)));
    seek(0);
    useClock.getState().setPlaying(true);
  }, [setPreset, setSeed, setCompare, editConfig]);

  const onPick = useCallback(
    (p: WallPoint, add: boolean) =>
      editConfig((c) => {
        if (add && c.blockages.length < 2) c.blockages.push({ at: p, state: c.blockages[0]?.state ?? 'full' });
        else if (add) c.blockages[1].at = p;
        else if (c.blockages.length) c.blockages[0].at = p;
        else c.blockages.push({ at: p, state: 'full' });
      }),
    [editConfig],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest?.('input, select, textarea')) return;
      const { speed, setSpeed } = useClock.getState();
      const k = e.key;
      if (k === ' ' && !el.closest?.('button')) {
        e.preventDefault();
        togglePlay();
      } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
        const d = k === 'ArrowLeft' ? -1 : 1;
        if (e.shiftKey) jumpEvent(runs[selected], d);
        else stepFrame(d);
      } else if (/^[1-5]$/.test(k) && !demo) {
        setPreset(PRESETS[Number(k) - 1].id);
        seek(0);
      } else if (k === '+' || k === '=') setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)] ?? 1);
      else if (k === '-' || k === '_') setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(speed) - 1)] ?? 1);
      else if (k === 'r' || k === 'R') {
        seek(0);
        useClock.getState().setPlaying(true);
      } else if ((k === 'v' || k === 'V') && !demo) toggleRealism();
      else if ((k === 'g' || k === 'G') && !demo) startDemo();
      else if (k === '?') setSheet((s) => !s);
      else if (k === 'Escape') setSheet(false);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [runs, selected, demo, startDemo, setPreset]);

  const fresh = (id: ControllerId) => {
    const rv = runs[id];
    return rv && JSON.stringify(rv.cfg) === JSON.stringify(config) ? rv : undefined;
  };
  const cols = shown.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2';
  const paneH = shown.length <= 2 ? 'min(58vh, 640px)' : '36vh';
  const real = !!config.realism;
  const tool = 'inline-flex h-8 items-center gap-2 rounded-sm border border-ink-700 px-3 text-xs text-ink-300 transition-[transform,border-color,color] duration-150 hover:border-ink-500 hover:text-ink-100 active:scale-[0.97] disabled:opacity-50';

  return (
    <main className="container-page min-h-dvh max-w-screen-2xl pb-8 pt-20">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 gap-2">
          <h1 className="text-2xl font-medium tracking-tight text-balance">Simulator</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
            <span className="text-ink-100">{presetById(presetId).name}</span>
            <span aria-hidden>·</span>
            <span className="num">seed {seed}</span>
            <span aria-hidden>·</span>
            <ModelInfo />
            {real && (
              <span className="num inline-flex h-6 items-center gap-1 rounded-xs bg-ink-800 px-2 text-2xs uppercase tracking-[0.08em] text-ink-100">
                <Factory size={14} strokeWidth={1.75} aria-hidden />
                Realistic
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={share} className={tool} aria-live="polite">
            {copied ? <Check size={14} strokeWidth={1.75} aria-hidden /> : <Share2 size={14} strokeWidth={1.75} aria-hidden />}
            {copied ? 'Link copied' : 'Share'}
          </button>
          <button
            onClick={startDemo}
            disabled={demo}
            className="inline-flex h-8 items-center gap-2 rounded-sm bg-amber-400 px-3 text-xs font-medium text-ink-900 transition-transform duration-150 active:scale-[0.97] disabled:opacity-50"
          >
            <Compass size={14} strokeWidth={1.75} aria-hidden />
            Guided demo
            <kbd className="num text-2xs opacity-70">G</kbd>
          </button>
          <button onClick={() => setSheet(true)} aria-label="Keyboard shortcuts (?)" title="Keyboard shortcuts (?)" className={`${tool} w-8 justify-center px-0`}>
            <Keyboard size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </header>
      {real && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-md border border-amber-400 bg-ink-900 px-3 py-2 text-xs text-pretty text-ink-100">
          <Info size={16} strokeWidth={1.75} className="shrink-0 text-amber-400" aria-hidden />
          Realistic mode: non-ideal plant effects, results are not comparable to idealised results.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-md border border-red-400 bg-ink-900 px-3 py-2 text-xs text-ink-100">
          <Info size={16} strokeWidth={1.75} className="shrink-0 text-red-400" aria-hidden />
          Simulation failed: {error}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="grid min-w-0 content-start gap-4 lg:col-span-8">
          <div className={`grid gap-4 ${cols}`}>
            {shown.map((id) => (
              <div key={id} className="min-w-0" style={{ ['--pane-h' as string]: paneH }}>
                <Pane
                  id={id}
                  rv={fresh(id) ?? runs[id]}
                  loading={loading}
                  selected={id === selected && shown.length > 1}
                  onSelect={() => setSel(id)}
                  panes={shown.length}
                  reduced={reduced}
                  onPick={onPick}
                  timerInterval={timerInterval}
                />
              </div>
            ))}
          </div>
          <div className="sticky bottom-4 z-20">
            <Transport runs={runs} order={shown} selected={selected} />
          </div>
        </div>
        <aside className="grid min-w-0 content-start gap-4 lg:col-span-4">
          {demo && <DemoOverlay rv={loading ? undefined : fresh('archhound')} onExit={exitDemo} />}
          <WaveformPanel rv={runs[selected]} />
          <ScenarioPanel maxCompare={mobile ? 2 : 4} demo={demo} />
        </aside>
      </div>

      <AnimatePresence>
        {sheet && (
          <motion.div
            className="fixed inset-0 z-60 grid place-items-center bg-ink-950/70 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            onClick={() => setSheet(false)}
          >
            <motion.div
              role="dialog"
              aria-label="Keyboard shortcuts"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              aria-modal="true"
              className="surface grid w-full max-w-sm gap-4 p-4 shadow-pop"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-medium">Keyboard shortcuts</h2>
                <button
                  autoFocus
                  onClick={() => setSheet(false)}
                  aria-label="Close"
                  className="grid size-8 place-items-center rounded-sm text-ink-300 transition-[transform,background-color,color] duration-150 hover:bg-ink-800 hover:text-ink-100 active:scale-[0.97]"
                >
                  <X size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-xs">
                {SHORTCUTS.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>
                      <kbd className="num inline-block rounded-xs border border-ink-700 bg-ink-850 px-2 py-1 text-2xs text-ink-100">{k}</kbd>
                    </dt>
                    <dd className="text-ink-300">{v}</dd>
                  </div>
                ))}
              </dl>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
