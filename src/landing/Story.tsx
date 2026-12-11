import { useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import { Activity, Crosshair, Gauge, RotateCcw, Ruler, Zap, type LucideIcon } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { CtrlState } from '../sim/types';
import { MicroLabel, h2Cls, ic } from './bits';
import { Hopper, type Drive } from './Hopper';
import { flowAt, flowMeasAt, fmtDt, latestBefore, type Rec } from './recording';

const STEPS: CtrlState[] = ['CALIBRATE', 'SENSE', 'LOCALIZE', 'ACTUATE', 'MEASURE', 'ADAPT'];
const ICONS: LucideIcon[] = [Ruler, Activity, Crosshair, Zap, Gauge, RotateCcw];
// reduced motion: the one frame each chapter rests on
const STILL = [0.5, 1, 1, 0.25, 1, 0.75];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const recAt = (r: Rec) => (Number.isFinite(r.recovered) ? r.recovered : r.actuate + 3);

/** chapter + progress within it -> which recording, which time, how sharp the posterior */
function frame(i: number, k: number, main: Rec, esc: Rec): Drive {
  switch (i) {
    case 0:
      return { rec: main, t: lerp(0, main.calEnd - 0.05, k), sharp: 1 };
    case 1:
      return { rec: main, t: lerp(main.calEnd, main.detect - 0.01, k), sharp: 1 };
    case 2:
      return { rec: main, t: lerp(main.detect, main.actuate - 0.01, k), sharp: lerp(0.12, 1, Math.min(1, k * 1.2)) };
    case 3:
      return { rec: main, t: lerp(main.actuate - 0.05, main.actuate + 0.9, k), sharp: 1 };
    case 4:
      return { rec: main, t: lerp(main.actuate + 0.9, recAt(main) + 1, k), sharp: 1 };
    default:
      return { rec: esc, t: lerp(esc.actuate - 0.2, recAt(esc) + 0.8, k), sharp: 1 };
  }
}

function copy(i: number, main: Rec, esc: Rec): { title: string; body: string } {
  const m = main.run.metrics;
  const e0 = main.estimates.find((e) => e.t >= main.detect) ?? main.estimates[0];
  const x = main.excess;
  const shot = main.clears[0];
  switch (i) {
    case 0:
      return {
        title: 'Learn the vessel first.',
        body: `Before anything blocks, each cannon fires small known pulses and six wall sensors time their arrival. The controller learns this hopper's wave speed: ${main.learnedV} m/s, against a true ${main.trueV.toFixed(0)} m/s.`,
      };
    case 1:
      return {
        title: 'Notice the flow drop.',
        body: `At ${main.run.config.onset.toFixed(0)} s material arches over the cone. The load cell under the outlet falls; below 60% for one second counts as a blockage, flagged here at ${main.detect.toFixed(2)} s.`,
      };
    case 2:
      return {
        title: 'Listen for the delay.',
        body: `Low-energy pulses go out again. Sensor ${x.sensor + 1} hears cannon ${x.cannon + 1} ${fmtDt(x.dt)} later than during calibration: something is in the way. Every path's extra delay votes on a map of the wall.`,
      };
    case 3:
      return {
        title: 'Fire one cannon.',
        body: `Only the cannon best placed to break the arch at the estimate fires: cannon ${(shot?.cannon ?? 0) + 1}, full energy, at ${main.actuate.toFixed(2)} s.${e0 ? ` The estimate was ${m.locError.toFixed(2)} m from the true arch.` : ''}`,
      };
    case 4:
      return {
        title: 'Check that it worked.',
        body: `The controller does not assume success. Flow back above 80% for 3 s counts as cleared: ${m.timeToClear.toFixed(2)} s after the arch formed, ${m.air.toFixed(2)} Nm³ of air.`,
      };
    default:
      return {
        title: 'If it did not clear, adapt.',
        body: `A missed shot rules out part of the map. ArchHound localizes again and escalates to the next-best cannon. In seed ${esc.seed} the first shot missed; it still cleared in ${esc.run.metrics.timeToClear.toFixed(2)} s with ${esc.run.metrics.firings} shots.`,
      };
  }
}

function readout(i: number, d: Drive, main: Rec): [string, string][] {
  const r = d.rec;
  const t = d.t;
  switch (i) {
    case 0:
      return [
        ['pulses', String(r.fires.filter((f) => f.purpose === 'calibrate' && f.t <= t).length)],
        ['learned v', t >= r.calEnd - 0.1 ? `${r.learnedV} m/s` : '…'],
        ['cal. air', `${r.run.metrics.airCalibration.toFixed(2)} Nm³`],
      ];
    case 1:
      return [
        ['t', `${t.toFixed(2)} s`],
        ['load cell', `${(flowMeasAt(r, t) * 100).toFixed(0)}%`],
        ['state', t >= r.detect - 0.02 ? 'blocked' : 'flowing'],
      ];
    case 2: {
      const e = latestBefore(r.estimates, t);
      return [
        ['paths', String(e?.sensorsUsed ?? 0)],
        ['confidence', e ? `${(e.confidence * 100).toFixed(0)}%` : '…'],
        ['max excess', fmtDt(main.excess.dt)],
      ];
    }
    case 3:
      return [
        ['cannon', String((r.clears[0]?.cannon ?? 0) + 1)],
        ['fired at', `${r.actuate.toFixed(2)} s`],
        ['energy', `${((r.clears[0]?.energy ?? 0) * 100).toFixed(0)}%`],
      ];
    case 4:
      return [
        ['flow', `${(flowAt(r, t) * 100).toFixed(0)}%`],
        ['time to clear', `${r.run.metrics.timeToClear.toFixed(2)} s`],
        ['shots', String(r.run.metrics.firings)],
      ];
    default:
      return [
        ['shots so far', String(r.clears.filter((f) => f.t <= t).length)],
        ['flow', `${(flowAt(r, t) * 100).toFixed(0)}%`],
        ['time to clear', `${r.run.metrics.timeToClear.toFixed(2)} s`],
      ];
  }
}

export function Story({ main, esc }: { main: Rec; esc: Rec }) {
  const reduce = !!useReducedMotion();
  const track = useRef<HTMLOListElement>(null);
  // phones: the stage covers the top half, so chapters switch when their text reaches the lower half
  const [narrow] = useState(() => !matchMedia('(min-width: 1024px)').matches);
  const { scrollYProgress } = useScroll({ target: track, offset: narrow ? ['start 70%', 'end 70%'] : ['start center', 'end center'] });
  const drive = useRef<Drive>(frame(0, reduce ? STILL[0] : 0, main, esc));
  const [view, setView] = useState({ i: 0, t: drive.current.t });

  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    const c = Math.min(5.999, Math.max(0, p * 6));
    const i = Math.floor(c);
    const k = reduce ? STILL[i] : c - i;
    drive.current = frame(i, k, main, esc);
    // reduced motion only re-renders when the chapter changes
    if (!reduce || i !== view.i) setView({ i, t: drive.current.t });
  });

  const d = drive.current;
  return (
    <section aria-labelledby="how" className="relative">
      <div className="container-page pt-16 lg:pt-24">
        <MicroLabel>How it works</MicroLabel>
        <h2 id="how" className={h2Cls}>
          Six steps, one loop, every number from a real run.
        </h2>
      </div>
      <div className="container-page grid lg:grid-cols-2 lg:gap-12">
        {/* sticky stage: top half on phones, right column on desktop */}
        <div className="sticky top-14 z-10 -mx-5 h-[46vh] border-b border-ink-700 bg-ink-950/85 backdrop-blur-sm sm:mx-0 lg:top-0 lg:col-start-2 lg:row-start-1 lg:h-dvh lg:border-0 lg:bg-transparent lg:backdrop-blur-none">
          <div className="flex h-full flex-col lg:py-16">
            <div className="relative min-h-0 flex-1" data-ripple-attract>
              <Hopper
                drive={drive}
                still={reduce}
                version={view.i}
                className="absolute inset-0"
                label={`Hopper at step ${view.i + 1} of 6, ${STEPS[view.i]}`}
              />
            </div>
            <div className="px-5 pb-3 sm:px-0 lg:pb-0">
              <LoadCell rec={d.rec} t={view.t} />
              <LoopDiagram active={view.i} />
            </div>
          </div>
        </div>
        <ol ref={track} className="relative lg:col-start-1 lg:row-start-1">
          {STEPS.map((s, i) => {
            const c = copy(i, main, esc);
            const live = i === view.i;
            const Icon = ICONS[i];
            return (
              <li key={s} className="flex min-h-[90dvh] flex-col justify-center pt-[46vh] pb-10 lg:min-h-dvh lg:py-16" aria-current={live ? 'step' : undefined}>
                <div className={`border-t pt-5 transition-colors duration-300 ${live ? 'border-ink-100' : 'border-ink-700'}`}>
                  <MicroLabel n={`0${i + 1}`} icon={<Icon {...ic(16)} className={live ? 'text-amber-400' : 'text-ink-500'} />}>
                    {s}
                  </MicroLabel>
                  <h3 className="mt-4 text-[clamp(1.6rem,3vw,2.25rem)] leading-tight font-semibold tracking-[-0.03em] text-balance">{c.title}</h3>
                  <p className="mt-3 max-w-md text-base leading-relaxed text-pretty text-ink-300">{c.body}</p>
                  <dl className="mt-6 grid max-w-md grid-cols-3 gap-3 font-mono text-2xs">
                    {(live ? readout(i, d, main) : readout(i, frame(i, STILL[i], main, esc), main)).map(([k, v]) => (
                      <div key={k} className="border-l border-ink-700 pl-2.5">
                        <dt className="text-ink-500">{k}</dt>
                        <dd className="num mt-1 text-sm text-ink-100">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/** load-cell trace of the current recording, with a cursor at t */
function LoadCell({ rec, t }: { rec: Rec; t: number }) {
  const W = 400;
  const H = 44;
  const end = recAt(rec) + 2;
  const pts = useMemo(() => {
    const tr = rec.run.trace;
    if (!tr) return '';
    const n = Math.min(tr.flowMeas.length, Math.ceil(end / tr.dt));
    return Array.from({ length: n }, (_, i) => `${((i * tr.dt) / end) * W},${H - 4 - Math.min(1.1, tr.flowMeas[i]) * (H - 10)}`).join(' ');
  }, [rec, end]);
  const x = (Math.min(t, end) / end) * W;
  return (
    <div className="mb-2">
      <div className="flex justify-between font-mono text-2xs text-ink-500">
        <span>load cell · discharge flow</span>
        <span className="num text-ink-300">{(flowMeasAt(rec, t) * 100).toFixed(0)}%</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-10 w-full" preserveAspectRatio="none" aria-hidden>
        <line x1="0" x2={W} y1={H - 4 - 0.6 * (H - 10)} y2={H - 4 - 0.6 * (H - 10)} className="stroke-ink-500" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <polyline points={pts} fill="none" className="stroke-ink-300" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
        <line x1={x} x2={x} y1="0" y2={H} className="stroke-amber-400" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** CALIBRATE -> ... -> ADAPT, with ADAPT looping back to LOCALIZE */
export function LoopDiagram({ active }: { active: number }) {
  const w = 92;
  const xs = STEPS.map((_, i) => 8 + i * w);
  return (
    <svg viewBox="0 0 560 74" className="w-full" role="img" aria-label={`Control loop, current step ${STEPS[active]}. ADAPT loops back to LOCALIZE.`}>
      <defs>
        <marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 0L6 3L0 6z" className="fill-ink-500" />
        </marker>
      </defs>
      {STEPS.slice(0, -1).map((_, i) => (
        <line key={i} x1={xs[i] + 78} x2={xs[i + 1] - 2} y1="18" y2="18" className="stroke-ink-500" markerEnd="url(#ah)" />
      ))}
      <path d={`M${xs[5] + 39} 31 V56 H${xs[2] + 39} V34`} fill="none" className={active === 5 ? 'stroke-ink-100' : 'stroke-ink-500'} strokeDasharray="3 3" markerEnd="url(#ah)" />
      <text x={(xs[3] + xs[4]) / 2 + 39} y="69" textAnchor="middle" className="fill-ink-500 font-mono" fontSize="9">
        not cleared
      </text>
      {STEPS.map((s, i) => {
        const on = i === active;
        return (
          <g key={s}>
            <rect x={xs[i]} y="6" width="78" height="24" rx="12" className={on ? 'fill-ink-100 stroke-ink-100' : 'fill-ink-900 stroke-ink-700'} style={{ transition: 'fill .25s, stroke .25s' }} />
            <text x={xs[i] + 39} y="21.5" textAnchor="middle" fontSize="9.5" letterSpacing="0.6" className={`font-mono ${on ? 'fill-ink-950' : 'fill-ink-300'}`}>
              {s}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
