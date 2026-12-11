import { LoaderCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import { onFrame } from '../../scene/clock';
import { calAirAt, errorTo, lastAt, stateAt, stepAt, VIS_SPEED, type RunView } from '../../scene/runData';
import { CONTROLLERS, PHYS } from '../../sim/controllers';
import { GRID_S, GRID_T, wallLength } from '../../sim/geometry';
import type { ControllerId, CtrlState, WallPoint } from '../../sim/types';
import { controllerColor } from '../../store';
import { cssVar, useTheme } from '../../theme';
import { useTick } from './hooks';

const HopperScene = lazy(() => import('../../scene/HopperScene'));
export const STATES: CtrlState[] = ['CALIBRATE', 'SENSE', 'LOCALIZE', 'ACTUATE', 'MEASURE', 'ADAPT'];
const SHORT: Record<CtrlState, string> = { CALIBRATE: 'CAL', SENSE: 'SENSE', LOCALIZE: 'LOC', ACTUATE: 'ACT', MEASURE: 'MEAS', ADAPT: 'ADAPT' };
// solid chips over the 3D view, so text keeps AA contrast whatever is rendered behind it
const chip = 'rounded-sm border border-ink-700 bg-ink-900 shadow-card';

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
      className={`surface @container relative flex h-full min-w-0 flex-col overflow-hidden transition-[box-shadow] duration-200 ${selected ? 'ring-2 ring-ink-300' : ''}`}
    >
      <div className="relative min-h-64" style={{ height: 'var(--pane-h, 50vh)' }}>
        {rv ? (
          <Suspense fallback={<Shimmer />}>
            <HopperScene rv={rv} panes={panes} reduced={reduced} onPick={onPick} />
          </Suspense>
        ) : (
          <Shimmer />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <div className="grid min-w-0 justify-items-start gap-2">
            <div className={`${chip} flex min-w-0 max-w-full items-center gap-2 px-2 py-1`}>
              <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
              <span className="truncate text-xs font-medium">{meta.label}</span>
              {id === 'timer' && timerInterval && <span className="num shrink-0 text-2xs text-ink-500">every {timerInterval.toFixed(1)} s</span>}
              {rv?.cfg.realism && <span className="num shrink-0 rounded-xs bg-ink-800 px-1 text-2xs uppercase tracking-[0.08em] text-ink-300">Realistic</span>}
            </div>
            {(loading || !rv) && (
              <div className={`${chip} num flex items-center gap-2 px-2 py-1 text-2xs uppercase tracking-[0.08em] text-ink-500`} role="status">
                <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden />
                Simulating
              </div>
            )}
          </div>
          {rv && <FlowReadout rv={rv} />}
        </div>
        {rv && <Caption rv={rv} />}
      </div>
      {rv ? <Dashboard rv={rv} color={color} /> : <DashboardSkeleton />}
    </section>
  );
}

function Shimmer() {
  return <div className="absolute inset-0 animate-pulse bg-ink-800" />;
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-3 border-t border-ink-700 p-3" aria-hidden>
      <div className="h-6 animate-pulse rounded-xs bg-ink-800" />
      <div className="h-20 animate-pulse rounded-md bg-ink-800" />
      <div className="h-16 animate-pulse rounded-md bg-ink-800" />
    </div>
  );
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
    <div className={`${chip} grid shrink-0 gap-1 px-2 py-1 text-right`}>
      <div className="num text-2xs uppercase tracking-[0.08em] text-ink-500">Load cell</div>
      <div className="num text-base leading-none">
        <span ref={num}>0.0</span>
        <span className="ml-1 text-2xs text-ink-300">kg/s</span>
      </div>
      <div className="h-1 w-20 overflow-hidden rounded-full bg-ink-800">
        <div ref={bar} className="h-full origin-left" />
      </div>
    </div>
  );
}

const TONE = { fire: 'var(--color-amber-400)', ok: 'var(--color-ok-400)', bad: 'var(--color-red-400)', info: 'var(--color-ink-500)' } as const;

function Caption({ rv }: { rv: RunView }) {
  const t = useTick(10);
  const i = lastAt(rv.captions, t);
  const c = i >= 0 ? rv.captions[i] : null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {c && (
          <motion.p
            key={i}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className={`${chip} flex max-w-full items-baseline gap-2 px-3 py-1 text-sm text-pretty text-ink-100`}
          >
            {/* the tone is carried by the dot; the text stays primary ink for contrast */}
            <span className="size-2 shrink-0 translate-y-px self-center rounded-full" style={{ background: TONE[c.tone] }} aria-hidden />
            <span className="num shrink-0 text-2xs text-ink-500">{c.t.toFixed(2)} s</span>
            <span className="min-w-0">{c.text}</span>
          </motion.p>
        )}
      </AnimatePresence>
      <span className={`${chip} num hidden px-2 text-2xs text-ink-500 @sm:block`}>wave motion on the wall slowed about {Math.round(rv.run.waveSpeed / VIS_SPEED)}× for visibility</span>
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
    <div className="grid gap-3 border-t border-ink-700 p-3 text-xs">
      <ol className="grid grid-cols-6 gap-1" aria-label="Controller state">
        {STATES.map((s) => {
          const on = s === st;
          return (
            <li
              key={s}
              title={s}
              aria-current={on ? 'step' : undefined}
              className={`num relative overflow-hidden rounded-xs py-1 text-center text-2xs tracking-[0.08em] transition-[background-color,color] duration-150 ${
                on ? 'bg-ink-100 text-ink-950' : seen.has(s) ? 'bg-ink-800 text-ink-300' : 'bg-ink-850 text-ink-500'
              }`}
            >
              {on && <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: color }} aria-hidden />}
              <span className="@lg:hidden">{SHORT[s]}</span>
              <span className="hidden @lg:inline">{s}</span>
            </li>
          );
        })}
      </ol>
      <div className="flex gap-3">
        <FlowScope rv={rv} color={color} />
        <WallMap rv={rv} t={t} />
      </div>
      <dl className="num grid grid-cols-2 gap-x-3 gap-y-2 @sm:grid-cols-3">
        <Metric k="Firings" v={String(firings)} />
        <Metric k="Air, operating" v={`${air.toFixed(2)} Nm³`} />
        <Metric k="Air, calibration" v={`${cal.toFixed(2)} Nm³`} />
        <Metric k="Recovery" v={recovery} accent={t >= rv.clearAt ? 'var(--color-ok-400)' : undefined} />
        <Metric k="Estimate error" v={est ? `${errorTo(rv.cfg, est.point).toFixed(2)} m` : 'none yet'} accent={est ? 'var(--color-teal-400)' : undefined} />
        <Metric k="Confidence" v={est ? `${(est.confidence * 100).toFixed(0)} %` : '—'} />
      </dl>
    </div>
  );
}

function Metric({ k, v, accent }: { k: string; v: string; accent?: string }) {
  return (
    <div className="grid min-w-0 gap-1">
      <dt className="truncate text-2xs uppercase tracking-[0.08em] text-ink-500">{k}</dt>
      <dd className="flex min-w-0 items-center gap-2 truncate text-xs text-ink-100">
        {accent && <span className="size-1.5 shrink-0 rounded-full" style={{ background: accent }} aria-hidden />}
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
  const theme = useTheme();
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
      const y = (f: number) => h - 6 - (Math.min(1.15, Math.max(0, f)) / 1.15) * (h - 26); // top band kept clear for the label
      g.strokeStyle = cssVar('--ink-500');
      g.lineWidth = 1;
      g.setLineDash([2, 3]);
      for (const lv of [PHYS.detectLevel, PHYS.recoverLevel]) {
        g.beginPath();
        g.moveTo(0, Math.round(y(lv)) + 0.5);
        g.lineTo(w, Math.round(y(lv)) + 0.5);
        g.stroke();
      }
      g.setLineDash([]);
      const tick = { clear: cssVar('--amber-400'), recovered: cssVar('--ok-400'), detect: cssVar('--red-400') };
      for (const tk of rv.ticks) {
        if (tk.kind === 'estimate') continue;
        g.fillStyle = tick[tk.kind];
        g.fillRect((tk.t / T) * w, h - 4, 1.5, 4);
      }
      g.strokeStyle = getComputedStyle(c).color;
      g.lineWidth = 1.5;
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
  }, [rv, theme]);
  return (
    <div ref={wrap} className="relative h-20 min-w-0 flex-1 overflow-hidden rounded-md border border-ink-700 bg-ink-850" role="img" aria-label="Load-cell flow trace over the run, thresholds at 60 and 80 percent">
      <canvas ref={cv} className="block h-full w-full" style={{ color }} />
      <div ref={head} className="absolute inset-y-0 left-0 w-px bg-ink-100" />
      <span className="num pointer-events-none absolute left-2 top-1 text-2xs text-ink-500">flow · {rv.cfg.duration} s · dashed 60 / 80 %</span>
    </div>
  );
}

/** unrolled wall: posterior (teal), estimate crosshair, truth (red), cannons (amber), sensors */
function WallMap({ rv, t }: { rv: RunView; t: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const ei = lastAt(rv.estimates, t);
  const k = stepAt(rv, t);
  const archKey = rv.run.trace!.arch.map((a) => a[k]).join();
  useEffect(() => {
    const c = cv.current!;
    const W = 128;
    const H = 80;
    const dpr = Math.min(2, devicePixelRatio);
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    const col = {
      bg: cssVar('--ink-850'),
      line: cssVar('--ink-700'),
      teal: cssVar('--teal-400'),
      cross: cssVar('--teal-300'),
      amber: cssVar('--amber-400'),
      sensor: cssVar('--ink-300'),
      red: cssVar('--red-400'),
      ok: cssVar('--ok-400'),
      dim: cssVar('--ink-500'),
    };
    g.fillStyle = col.bg;
    g.fillRect(0, 0, W, H);
    const L = wallLength(rv.cfg.hopper);
    const X = (th: number) => ((((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * W;
    const Y = (s: number) => (s / L) * H;
    if (ei >= 0) {
      const m = rv.estimates[ei].map;
      const mx = Math.max(...m) || 1;
      const cw = W / GRID_T;
      const ch = H / GRID_S;
      g.fillStyle = col.teal;
      for (let si = 0; si < GRID_S; si++)
        for (let ti = 0; ti < GRID_T; ti++) {
          const v = m[si * GRID_T + ti] / mx;
          if (v < 0.02) continue;
          g.globalAlpha = Math.pow(v, 0.8) * 0.85;
          g.fillRect(ti * cw - cw / 2, si * ch, cw + 0.5, ch + 0.5);
          if (ti === 0) g.fillRect(W - cw / 2, si * ch, cw / 2 + 0.5, ch + 0.5);
        }
      g.globalAlpha = 1;
    }
    g.strokeStyle = col.line;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, Math.round(Y(rv.cfg.hopper.H)) + 0.5);
    g.lineTo(W, Math.round(Y(rv.cfg.hopper.H)) + 0.5);
    g.stroke();
    g.fillStyle = col.amber;
    for (const c2 of rv.cfg.cannons) g.fillRect(X(c2.theta) - 2, Y(c2.s) - 2, 4, 4);
    for (const s of rv.cfg.sensors) {
      const x = X(s.at.theta);
      const y = Y(s.at.s);
      if (s.alive) {
        g.fillStyle = col.sensor;
        g.beginPath();
        g.arc(x, y, 1.8, 0, 7);
        g.fill();
      } else {
        g.strokeStyle = col.red;
        g.lineWidth = 1.25;
        g.beginPath();
        g.moveTo(x - 2.5, y - 2.5);
        g.lineTo(x + 2.5, y + 2.5);
        g.moveTo(x + 2.5, y - 2.5);
        g.lineTo(x - 2.5, y + 2.5);
        g.stroke();
      }
    }
    rv.cfg.blockages.forEach((b, i) => {
      const st = rv.run.trace!.arch[i]?.[k] ?? -1;
      g.strokeStyle = st >= 1 ? col.red : st === 0 ? col.ok : col.dim;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(X(b.at.theta), Y(b.at.s), 4, 0, 7);
      g.stroke();
    });
    if (ei >= 0) {
      const p = rv.estimates[ei].point;
      const x = Math.round(X(p.theta)) + 0.5;
      const y = Math.round(Y(p.s)) + 0.5;
      g.strokeStyle = col.cross;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - 6, y);
      g.lineTo(x + 6, y);
      g.moveTo(x, y - 6);
      g.lineTo(x, y + 6);
      g.stroke();
    }
  }, [rv, ei, archKey, k, theme]);
  return (
    <figure className="relative hidden shrink-0 @sm:block">
      <canvas ref={cv} className="block h-20 w-32 rounded-md border border-ink-700" role="img" aria-label="Unrolled wall map: estimate in teal, true blockage in red" />
      <figcaption className="num pointer-events-none absolute left-1 top-1 rounded-xs bg-ink-850 px-1 text-2xs text-ink-500">wall map</figcaption>
    </figure>
  );
}
