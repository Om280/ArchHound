import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { onFrame, seek, useClock } from '../../scene/clock';
import { errorTo, lastAt, type RunView } from '../../scene/runData';
import { PHYS } from '../../sim/controllers';

interface Card {
  at: number; // sim time the card appears (playback pauses there)
  hold: number; // seconds of wall-clock reading time
  step: string;
  text: string;
}

/** cards are written from this run's own events, so the numbers on them are the simulator's */
function script(rv: RunView): Card[] {
  const ev = rv.run.events;
  const N = rv.cfg.cannons.length;
  const learned = ev.find((e) => e.kind === 'caption' && /wave speed/i.test(e.text));
  const detect = ev.find((e) => e.kind === 'detect');
  const td = detect?.t ?? rv.cfg.onset + 1;
  const shot = rv.fires.find((f) => f.purpose === 'clear' && f.t >= td - 1e-6);
  const shots = shot ? rv.fires.filter((f) => f.purpose === 'clear' && Math.abs(f.t - shot.t) < 1e-6) : [];
  // the estimate the first clearing shot was aimed with
  const ei = shot ? lastAt(rv.estimates, shot.t) : -1;
  const est = ei >= 0 ? rv.estimates[ei] : undefined;
  const adapt = rv.states.find((s) => s.state === 'ADAPT');
  const detectCap = ev.find((e) => e.kind === 'caption' && Math.abs(e.t - td) < 1e-6);
  const m = rv.run.metrics;
  const cards: Card[] = [
    {
      at: 0.4,
      hold: 4.5,
      step: 'Calibrate',
      text: `Once, at commissioning, each of the ${N} cannons fires ${PHYS.calibrationReps} small known pulses. The sensors time every arrival, so the controller learns this vessel: ${
        learned && learned.kind === 'caption' ? learned.text.replace(/\.$/, '').toLowerCase() : 'its wave speed'
      } and each sensor's own delay.`,
    },
    {
      at: Math.min(rv.cfg.onset + 0.03, td - 0.02),
      hold: 4,
      step: 'Sense',
      text: `At ${rv.cfg.onset.toFixed(1)} s an arch forms on the cone (red dashed ring). The controller cannot see it. It watches the load cell, and when flow first dips it probes the wall with small pulses.`,
    },
    {
      at: td + 0.005,
      hold: 4,
      step: 'Detect',
      text: `${td.toFixed(2)} s: ${detectCap && detectCap.kind === 'caption' ? detectCap.text : 'blockage declared.'}`,
    },
  ];
  if (est)
    cards.push({
      at: Math.min(est.t + 0.5, (shot?.t ?? Infinity) - 0.01),
      hold: 5.5,
      step: 'Localize',
      text: `Low-energy pulses from every cannon. Paths that pass near the arch arrive late and weak. The teal map is the resulting posterior over the wall; its peak is ${errorTo(
        rv.cfg,
        est.point,
      ).toFixed(2)} m from the true arch, confidence ${(est.confidence * 100).toFixed(0)}%.`,
    });
  if (shot)
    cards.push({
      at: shot.t + 0.35,
      hold: 4.5,
      step: 'Actuate',
      text: `It ranks cannons by expected chance of breaking the arch under that map and fires ${
        shots.length > 1 ? `cannons ${shots.map((s) => s.cannon + 1).join(' and ')}: no single cannon was likely enough to break it, so it fans out to two` : `cannon ${shot.cannon + 1}`
      }. The others stay charged.`,
    });
  if (m.recovered)
    cards.push({
      at: Math.max(rv.clearAt, ev.find((e) => e.kind === 'recovered')?.t ?? 0) + 0.2,
      hold: 4.5,
      step: 'Measure',
      text: `It waits ${PHYS.measureWindow} s and reads the load cell. Flow is back: recovered ${m.timeToClear.toFixed(2)} s after the arch formed, with ${m.firings} clearing shot${
        m.firings === 1 ? '' : 's'
      }.`,
    });
  cards.push({
    at: (adapt?.t ?? (m.recovered ? Math.max(rv.clearAt, ev.find((e) => e.kind === 'recovered')?.t ?? 0) : 20)) + 0.5,
    hold: 6,
    step: 'Adapt',
    text: adapt
      ? `Flow did not come back, so it rules out the places that shot should have cleared and escalates to more cannons.`
      : `Not needed in this run. Had flow stayed low, it would rule out the places that shot should have cleared, re-localize and escalate to more cannons.`,
  });
  return cards.sort((a, b) => a.at - b.at);
}

export function DemoOverlay({ rv, onExit }: { rv?: RunView; onExit: () => void }) {
  const cards = useMemo(() => (rv ? script(rv) : []), [rv]);
  const [i, setI] = useState(-1);
  const next = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!cards.length) return;
    next.current = 0;
    seek(0);
    useClock.getState().setSpeed(0.5);
    useClock.getState().setPlaying(true);
    const off = onFrame((t) => {
      const c = cards[next.current];
      if (!c || t < c.at) return;
      const idx = next.current++;
      useClock.getState().setPlaying(false);
      seek(c.at);
      setI(idx);
      timer.current = setTimeout(() => {
        if (idx === cards.length - 1) return onExit();
        useClock.getState().setPlaying(true);
      }, c.hold * 1000);
    });
    return () => (off(), clearTimeout(timer.current));
  }, [cards, onExit]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onExit();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onExit]);
  const c = cards[i];
  return (
    <div
      className="surface fixed inset-x-4 bottom-32 z-40 grid gap-3 p-4 shadow-pop lg:static lg:inset-auto"
      role="dialog"
      aria-label="Guided demo"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <span className="num text-2xs uppercase tracking-[0.08em] text-amber-400">Guided demo · seed {rv?.cfg.seed ?? 1}</span>
        <div className="ml-auto flex gap-1" aria-hidden>
          {cards.map((_, j) => (
            <span key={j} className={`h-1 w-4 rounded-full transition-colors duration-300 ${j <= i ? 'bg-amber-400' : 'bg-ink-700'}`} />
          ))}
        </div>
        <button
          onClick={onExit}
          aria-label="Skip the guided demo (Esc)"
          title="Skip (Esc)"
          className="grid size-8 shrink-0 place-items-center rounded-sm text-ink-300 transition-[transform,background-color,color] duration-150 hover:bg-ink-800 hover:text-ink-100 active:scale-[0.97]"
        >
          <X size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {c ? (
          <motion.div
            key={i}
            className="grid gap-1"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
          >
            <h3 className="flex items-baseline gap-2 text-base font-medium tracking-tight">
              <span className="num text-xs text-ink-500">
                {i + 1}/{cards.length}
              </span>
              {c.step}
            </h3>
            <p className="text-sm leading-relaxed text-pretty text-ink-300">{c.text}</p>
          </motion.div>
        ) : (
          <motion.p key="wait" className="text-sm text-ink-300" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {rv ? 'Running from t = 0 at half speed…' : 'Simulating the clean scenario…'}
          </motion.p>
        )}
      </AnimatePresence>
      <p className="num text-2xs text-pretty text-ink-500">
        Reduced-order model{rv?.cfg.realism ? ', realistic mode' : ''}. Every number on these cards comes from this run.
      </p>
    </div>
  );
}
