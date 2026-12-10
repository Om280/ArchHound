import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DemoOverlay } from '../components/sim/Demo';
import { useMedia, useReducedMotion, useRuns } from '../components/sim/hooks';
import { Pane } from '../components/sim/Pane';
import { applySharedEdits, ScenarioPanel } from '../components/sim/ScenarioPanel';
import { jumpEvent, stepFrame, togglePlay, Transport } from '../components/sim/Transport';
import { WaveformPanel } from '../components/sim/WaveformPanel';
import { seek, SPEEDS, useClock } from '../scene/clock';
import { PRESETS } from '../sim/presets';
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
  const saved = useRef<{ presetId: string; seed: number; compare: ControllerId[]; config: ScenarioConfig } | null>(null);

  const startDemo = useCallback(() => {
    if (saved.current) return;
    saved.current = { presetId, seed, compare, config };
    setPreset('clean');
    setSeed(1);
    setCompare(['archhound']);
    setDemo(true);
  }, [presetId, seed, compare, config, setPreset, setSeed, setCompare]);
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
      } else if ((k === 'g' || k === 'G') && !demo) startDemo();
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

  return (
    <main className="mx-auto min-h-dvh max-w-[1800px] px-3 pb-6 pt-[68px] sm:px-4">
      <header className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-medium tracking-tight">Simulator</h1>
          <p className="text-xs text-ink-500">
            Same seeded scenario, every controller, one clock. <span className="num text-amber-400/80">Reduced-order model</span>, simulated first, then played back.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={startDemo}
            disabled={demo}
            className="rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-medium text-ink-950 transition-transform duration-150 active:scale-[0.97] disabled:opacity-50"
          >
            Guided demo <span className="num ml-1 text-[10px] opacity-60">G</span>
          </button>
          <button
            onClick={() => setSheet(true)}
            aria-label="Keyboard shortcuts"
            className="num grid h-7 w-7 place-items-center rounded-full border border-ink-700 text-xs text-ink-300 transition-transform duration-150 active:scale-[0.97]"
          >
            ?
          </button>
        </div>
      </header>
      {error && <p className="mb-2 rounded-md border border-red-400/40 px-3 py-2 text-xs text-red-400">Simulation failed: {error}</p>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-3">
          <div className={`grid gap-3 ${cols}`}>
            {shown.map((id) => (
              <div key={id} className="flex min-w-0 flex-col" style={{ ['--pane-h' as string]: paneH }}>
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
          <div className="sticky bottom-3 z-20">
            <Transport runs={runs} order={shown} selected={selected} />
          </div>
        </div>
        <aside className="grid min-w-0 content-start gap-3">
          <WaveformPanel rv={runs[selected]} />
          <ScenarioPanel maxCompare={mobile ? 2 : 4} />
        </aside>
      </div>

      {demo && <DemoOverlay rv={loading ? undefined : fresh('archhound')} onExit={exitDemo} />}

      <AnimatePresence>
        {sheet && (
          <motion.div
            className="fixed inset-0 z-[60] grid place-items-center bg-ink-950/60 p-4 backdrop-blur-sm"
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
              className="w-full max-w-sm rounded-2xl border border-ink-700 bg-ink-900 p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="mb-3 text-sm font-medium">Keyboard shortcuts</h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                {SHORTCUTS.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>
                      <kbd className="num rounded border border-ink-700 bg-ink-850 px-1.5 py-0.5 text-[10px] text-ink-100">{k}</kbd>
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
