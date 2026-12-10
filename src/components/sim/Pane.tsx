import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import { onFrame } from '../../scene/clock';
import { calAirAt, errorTo, lastAt, stateAt, stepAt, VIS_SPEED, type RunView } from '../../scene/runData';
import { CONTROLLERS, PHYS } from '../../sim/controllers';
import { GRID_S, GRID_T, wallLength } from '../../sim/geometry';
import type { ControllerId, CtrlState, WallPoint } from '../../sim/types';
import { controllerColor } from '../../store';
import { useTick } from './hooks';

const HopperScene = lazy(() => import('../../scene/HopperScene'));
export const STATES: CtrlState[] = ['CALIBRATE', 'SENSE', 'LOCALIZE', 'ACTUATE', 'MEASURE', 'ADAPT'];

interface PaneProps {
  id: ControllerId;
  rv?: RunView;
  loading: boolean;
  selected: boolean;
  onSelect: () => void;
  panes: number;
  reduced: boolean;
  onPick: (p: WallPoint, add: boolean) => void;
  timerInterval: number | null;
}

export function Pane({ id, rv, loading, selected, onSelect, panes, reduced, onPick, timerInterval }: PaneProps) {
  const meta = CONTROLLERS.find((c) => c.id === id)!;
  const color = controllerColor(id);
  return (
    <section
      aria-label={`${meta.label} simulation`}
      onPointerDown={onSelect}
      className={`relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-ink-900/60 transition-colors duration-200 ${
        selected ? 'border-ink-500/80' : 'border-ink-700/60'
      }`}
    >
      <div className="relative min-h-[260px]" style={{ height: "var(--pane-h, 50vh)" }}>
        {rv ? (
          <Suspense fallback={<Shimmer />}>
            <HopperScene rv={rv} panes={panes} reduced={reduced} onPick={onPick} />
          </Suspense>
        ) : (
          <Shimmer />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <div className="flex min-w-0 items-center gap-2 rounded-full border border-ink-700/60 bg-ink-950/70 px-2.5 py-1 backdrop-blur-md">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
            <span className="truncate text-xs font-medium">{meta.label}</span>
            {id === 'timer' && timerInterval && <span className="num shrink-0 text-[10px] text-ink-500">every {timerInterval.toFixed(1)} s</span>}
          </div>
          {rv && <FlowReadout rv={rv} />}
        </div>
        {loading && (
          <div className="num pointer-events-none absolute left-3 top-12 text-[10px] uppercase tracking-wider text-ink-500" aria-live="polite">
            simulating…
          </div>
        )}
        {rv && <Caption rv={rv} />}
      </div>
      {rv && <Dashboard rv={rv} color={color} />}
    </section>
  );
}

function Shimmer() {
  return <div className="absolute inset-0 animate-pulse bg-[radial-gradient(ellipse_at_center,var(--color-ink-850),transparent_70%)]" />;
}

/** load-cell reading, updated every frame without React */
function FlowReadout({ rv }: { rv: RunView }) {
  const num = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      onFrame((t) => {
        const k = stepAt(rv, t);
        const f = rv.run.trace!.flowMeas[k];
        if (num.current) num.current.textContent = Math.max(0, f * PHYS.nominalFlow).toFixed(1);
        if (bar.current) {
          bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, f))})`;
          bar.current.style.background = f < PHYS.detectLevel ? 'var(--color-red-400)' : f > PHYS.recoverLevel ? 'var(--color-ok-400)' : 'var(--color-amber-400)';
        }
      }),
    [rv],
  );
  return (
    <div className="rounded-lg border border-ink-700/60 bg-ink-950/70 px-2.5 py-1.5 text-right backdrop-blur-md">
      <div className="num text-[9px] uppercase tracking-wider text-ink-500">Load cell</div>
      <div className="num text-lg leading-none">
        <span ref={num}>0.0</span>
        <span className="ml-1 text-[10px] text-ink-300">kg/s</span>
      </div>
      <div className="mt-1 h-0.5 w-20 overflow-hidden rounded bg-ink-700">
        <div ref={bar} className="h-full origin-left" />
      </div>
    </div>
  );
}

function Caption({ rv }: { rv: RunView }) {
  const t = useTick(10);
  const i = lastAt(rv.captions, t);
  const c = i >= 0 ? rv.captions[i] : null;
  const tone = c?.tone === 'fire' ? 'text-amber-400' : c?.tone === 'ok' ? 'text-ok-400' : c?.tone === 'bad' ? 'text-red-400' : 'text-ink-100';
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 p-3" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {c && (
          <motion.p
            key={i}
            initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className={`max-w-[92%] rounded-md bg-ink-950/80 px-2.5 py-1 text-center text-[13px] leading-snug backdrop-blur-md ${tone}`}
          >
            <span className="num mr-2 text-[10px] text-ink-500">{c.t.toFixed(2)} s</span>
            {c.text}
          </motion.p>
        )}
      </AnimatePresence>
      <span className="num text-[9px] text-ink-500">wave motion on the wall slowed ≈{Math.round(rv.run.waveSpeed / VIS_SPEED)}× for visibility</span>
    </div>
  );
}

function Dashboard({ rv, color }: { rv: RunView; color: string }) {
  const t = useTick(10);
  const st = stateAt(rv, t);
  const seen = new Set(rv.states.filter((s) => s.t <= t).map((s) => s.state));
  const ei = lastAt(rv.estimates, t);
  const est = ei >= 0 ? rv.estimates[ei] : null;
  const k = stepAt(rv, t);
  const firings = rv.fires.filter((f) => f.t <= t && f.purpose === 'clear').length;
  const air = rv.run.trace!.air[k];
  const cal = calAirAt(rv, t);
  const onset = rv.cfg.onset;
  const recovery = t >= rv.clearAt ? `${rv.run.metrics.timeToClear.toFixed(2)} s` : t > onset ? `${(t - onset).toFixed(1)} s…` : '—';
  return (
    <div className="grid gap-2 border-t border-ink-700/60 p-2.5 text-xs">
      <ol className="grid grid-cols-6 gap-1" aria-label="Controller state">
        {STATES.map((s) => {
          const on = s === st;
          return (
            <li
              key={s}
              aria-current={on ? 'step' : undefined}
              className="num truncate rounded px-1 py-1 text-center text-[9px] tracking-wider transition-[background-color,color] duration-150"
              style={{
                background: on ? color : seen.has(s) ? 'color-mix(in oklab, var(--color-ink-700) 70%, transparent)' : 'var(--color-ink-850)',
                color: on ? 'var(--color-ink-950)' : seen.has(s) ? 'var(--color-ink-300)' : 'var(--color-ink-500)',
              }}
            >
              <span className="sm:hidden">{s.slice(0, 4)}</span>
              <span className="hidden sm:inline">{s}</span>
            </li>
          );
        })}
      </ol>
      <div className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_auto_auto]">
        <FlowScope rv={rv} color={color} />
        <WallMap rv={rv} t={t} />
        <dl className="num col-span-2 grid grid-cols-3 gap-x-3 gap-y-0.5 text-[10px] sm:col-span-1 sm:grid-cols-[auto_auto] sm:content-start">
          <Metric k="Firings" v={String(firings)} />
          <Metric k="Air, operating" v={`${air.toFixed(2)} Nm³`} />
          <Metric k="Air, calibration" v={`${cal.toFixed(2)} Nm³`} />
          <Metric k="Time to recovery" v={recovery} accent={t >= rv.clearAt ? 'var(--color-ok-400)' : undefined} />
          <Metric k="Estimate error" v={est ? `${errorTo(rv.cfg, est.point).toFixed(2)} m` : 'no estimate'} accent={est ? 'var(--color-teal-400)' : undefined} />
          <Metric k="Confidence" v={est ? `${(est.confidence * 100).toFixed(0)} %` : '—'} />
        </dl>
      </div>
    </div>
  );
}

function Metric({ k, v, accent }: { k: string; v: string; accent?: string }) {
  return (
    <div className="contents">
      <dt className="text-ink-500 sm:pr-2">{k}</dt>
      <dd className="text-ink-100 sm:text-right" style={accent ? { color: accent } : undefined}>
        {v}
      </dd>
    </div>
  );
}

/** oscilloscope of the load-cell trace with thresholds, event ticks and a per-frame playhead */
function FlowScope({ rv, color }: { rv: RunView; color: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const c = cv.current!;
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio);
      const w = c.clientWidth;
      const h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      const tr = rv.run.trace!;
      const T = rv.cfg.duration;
      const y = (f: number) => h - 4 - Math.min(1.15, Math.max(0, f)) * (h - 10);
      g.strokeStyle = '#2a2f3a';
      g.setLineDash([2, 3]);
      for (const lv of [PHYS.detectLevel, PHYS.recoverLevel]) {
        g.beginPath();
        g.moveTo(0, y(lv));
        g.lineTo(w, y(lv));
        g.stroke();
      }
      g.setLineDash([]);
      for (const tk of rv.ticks) {
        if (tk.kind === 'estimate') continue;
        g.fillStyle = tk.kind === 'clear' ? '#ffb547' : tk.kind === 'recovered' ? '#7ddc6f' : '#ff5d5d';
        g.fillRect((tk.t / T) * w, h - 3, 1, 3);
      }
      g.strokeStyle = getComputedStyle(c).color;
      g.lineWidth = 1.25;
      g.beginPath();
      tr.flowMeas.forEach((f, i) => {
        const x = ((i * tr.dt) / T) * w;
        if (i) g.lineTo(x, y(f));
        else g.moveTo(x, y(f));
      });
      g.stroke();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    const off = onFrame((t) => {
      if (head.current && wrap.current) head.current.style.transform = `translateX(${(t / rv.cfg.duration) * wrap.current.clientWidth}px)`;
    });
    return () => (ro.disconnect(), off());
  }, [rv]);
  return (
    <div ref={wrap} className="relative h-[72px] min-w-0 overflow-hidden rounded-md border border-ink-700/60 bg-ink-950" aria-label="Load-cell flow trace, 60 s">
      <canvas ref={cv} className="h-full w-full" style={{ color }} />
      <div ref={head} className="absolute inset-y-0 left-0 w-px bg-ink-100/80" />
      <span className="num pointer-events-none absolute left-1 top-0.5 text-[9px] text-ink-500">flow · 60 s · dashed 60% / 80%</span>
    </div>
  );
}

/** unrolled wall: posterior (teal), estimate crosshair, truth (red), cannons (amber), sensors */
function WallMap({ rv, t }: { rv: RunView; t: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const ei = lastAt(rv.estimates, t);
  const k = stepAt(rv, t);
  const archKey = rv.run.trace!.arch.map((a) => a[k]).join();
  useEffect(() => {
    const c = cv.current!;
    const W = 132;
    const H = 72;
    const dpr = Math.min(2, devicePixelRatio);
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.fillStyle = '#0a0b0d';
    g.fillRect(0, 0, W, H);
    const L = wallLength(rv.cfg.hopper);
    const X = (th: number) => ((((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * W;
    const Y = (s: number) => (s / L) * H;
    if (ei >= 0) {
      const m = rv.estimates[ei].map;
      const mx = Math.max(...m) || 1;
      const cw = W / GRID_T;
      const ch = H / GRID_S;
      for (let si = 0; si < GRID_S; si++)
        for (let ti = 0; ti < GRID_T; ti++) {
          const v = m[si * GRID_T + ti] / mx;
          if (v < 0.02) continue;
          g.fillStyle = `rgba(46,230,201,${Math.pow(v, 0.8) * 0.9})`;
          g.fillRect(ti * cw - cw / 2, si * ch, cw + 0.5, ch + 0.5);
          if (ti === 0) g.fillRect(W - cw / 2, si * ch, cw / 2 + 0.5, ch + 0.5);
        }
    }
    g.strokeStyle = '#2a2f3a';
    g.beginPath();
    g.moveTo(0, Y(rv.cfg.hopper.H));
    g.lineTo(W, Y(rv.cfg.hopper.H));
    g.stroke();
    for (const c2 of rv.cfg.cannons) {
      g.fillStyle = '#ffb547';
      g.fillRect(X(c2.theta) - 2, Y(c2.s) - 2, 4, 4);
    }
    for (const s of rv.cfg.sensors) {
      g.fillStyle = s.alive ? '#a3a9b5' : '#ff5d5d';
      if (s.alive) {
        g.beginPath();
        g.arc(X(s.at.theta), Y(s.at.s), 1.8, 0, 7);
        g.fill();
      } else g.fillText('×', X(s.at.theta) - 3, Y(s.at.s) + 3);
    }
    rv.cfg.blockages.forEach((b, i) => {
      const st = rv.run.trace!.arch[i]?.[k] ?? -1;
      g.strokeStyle = st >= 1 ? '#ff5d5d' : st === 0 ? '#7ddc6f' : '#6b3a3a';
      g.lineWidth = 1.25;
      g.beginPath();
      g.arc(X(b.at.theta), Y(b.at.s), 4, 0, 7);
      g.stroke();
    });
    if (ei >= 0) {
      const p = rv.estimates[ei].point;
      const x = X(p.theta);
      const y = Y(p.s);
      g.strokeStyle = '#6ff0dc';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - 6, y);
      g.lineTo(x + 6, y);
      g.moveTo(x, y - 6);
      g.lineTo(x, y + 6);
      g.stroke();
    }
  }, [rv, ei, archKey, k]);
  return (
    <figure className="hidden flex-col gap-0.5 sm:flex">
      <canvas ref={cv} className="h-[72px] w-[132px] rounded-md border border-ink-700/60" role="img" aria-label="Unrolled wall map: estimate in teal, true blockage in red" />
      <figcaption className="num text-[9px] text-ink-500">unrolled wall · θ → · s ↓</figcaption>
    </figure>
  );
}

