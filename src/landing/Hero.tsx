import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Play } from 'lucide-react';
import { useRef } from 'react';
import { navigate } from '../router';
import { CountUp, MicroLabel, btnGhost, btnPrimary, ic, item } from './bits';
import { Hopper, type Drive } from './Hopper';
import { flowMeasAt, latestBefore, stateAt, type Rec } from './recording';

const SPEED = 0.7; // recording seconds per real second

export function Hero({ rec }: { rec: Rec | null }) {
  const reduce = !!useReducedMotion();
  return (
    <section className="container-page relative grid min-h-dvh items-center gap-8 pt-24 pb-12 lg:grid-cols-2 lg:gap-12">
      <motion.div initial="hidden" animate="show" transition={{ staggerChildren: 0.07, delayChildren: 0.05 }} className="relative z-10">
        <motion.div variants={item}>
          <MicroLabel>ArchHound · closed-loop hopper clearing</MicroLabel>
        </motion.div>
        <motion.h1 variants={item} className="mt-6 text-[clamp(2.6rem,5.6vw,4.5rem)] leading-[0.98] font-semibold tracking-[-0.04em] text-balance">
          Find the blockage.
          <br />
          <span className="text-ink-300">Fire one cannon.</span>
        </motion.h1>
        <motion.p variants={item} className="mt-6 max-w-[34rem] text-lg leading-relaxed text-pretty text-ink-300">
          ArchHound listens to vibrations on a hopper wall, works out where material has arched, fires the one air cannon placed to break it, then checks the
          discharge to make sure it worked.
        </motion.p>
        <motion.div variants={item} className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button className={btnPrimary} onClick={() => navigate('/sim', { preset: 'clean', seed: 1 })}>
            Try the simulator <ArrowRight {...ic(16)} />
          </button>
          <button className={btnGhost} onClick={() => navigate('/sim', { preset: 'clean', seed: 1, demo: 1 })}>
            <Play {...ic(14)} />
            Watch the guided demo
          </button>
        </motion.div>
        <motion.dl variants={item} className="mt-12 grid max-w-md grid-cols-3 gap-4 border-t border-ink-700 pt-4">
          <Stat label="time to clear" unit="s" value={rec?.run.metrics.timeToClear} digits={2} />
          <Stat label="clearing shots" value={rec?.run.metrics.firings} />
          <Stat label="first-guess error" unit="m" value={rec?.run.metrics.locError} digits={2} />
        </motion.dl>
        <motion.p variants={item} className="mt-3 font-mono text-2xs text-ink-500">
          {rec ? `clean wall · seed ${rec.seed} · reduced-order model, recorded in your browser` : 'recording a run…'}
        </motion.p>
      </motion.div>

      <div className="relative -mx-5 h-[58vh] min-h-[360px] sm:mx-0 lg:h-[78vh]" data-ripple-attract>
        {rec && <HeroScene rec={rec} still={reduce} />}
      </div>
    </section>
  );
}

function Stat({ label, value, unit, digits = 0 }: { label: string; value?: number; unit?: string; digits?: number }) {
  return (
    <div className="flex flex-col justify-between">
      <dt className="font-mono text-2xs tracking-[0.08em] text-ink-500 uppercase">{label}</dt>
      <dd className="num mt-1 text-2xl text-ink-100">
        {value === undefined ? '–' : <CountUp value={value} digits={digits} />}
        {unit && <span className="ml-1 text-sm text-ink-500">{unit}</span>}
      </dd>
    </div>
  );
}

function HeroScene({ rec, still }: { rec: Rec; still: boolean }) {
  const start = Math.max(0, rec.run.config.onset - 0.4);
  const end = (Number.isFinite(rec.recovered) ? rec.recovered : rec.actuate + 2) + 1.6;
  // reduced motion: one frame, just after the clearing shot with the estimate still showing
  const drive = useRef<Drive>({ rec, t: still ? rec.actuate + 0.05 : start, sharp: 1 });
  const hud = useRef<HTMLDivElement>(null);
  const cap = useRef<HTMLParagraphElement>(null);
  const advance = (d: Drive, dt: number) => {
    d.t += dt * SPEED;
    if (d.t <= end) return false;
    d.t = start;
    return true;
  };
  const onFrame = (d: Drive) => {
    if (hud.current) hud.current.textContent = `${stateAt(rec, d.t).padEnd(9)}  t ${d.t.toFixed(2)} s  load cell ${(flowMeasAt(rec, d.t) * 100).toFixed(0).padStart(3)}%`;
    const c = latestBefore(rec.captions, d.t);
    if (cap.current && c && cap.current.textContent !== c.text) cap.current.textContent = c.text;
  };
  return (
    <>
      <Hopper
        drive={drive}
        advance={advance}
        onFrame={onFrame}
        still={still}
        className="absolute inset-0"
        label="Animated glass hopper replaying a recorded run: interrogation pulses ripple across the wall, a teal estimate converges on the arch, one cannon fires and material flows out."
      />
      <div className="pointer-events-none absolute inset-x-5 bottom-3 sm:inset-x-0" aria-hidden>
        <div ref={hud} className="num text-2xs whitespace-pre text-ink-300" />
        <p ref={cap} className="mt-1 max-w-sm font-mono text-2xs text-ink-500" />
      </div>
      <div className="pointer-events-none absolute top-2 right-5 flex gap-4 font-mono text-2xs text-ink-500 sm:right-0" aria-hidden>
        <span className="flex items-center gap-1.5"><i className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />pulse</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-1.5 w-1.5 rounded-full bg-teal-400" />estimate</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-1.5 w-1.5 rounded-full bg-red-400" />true arch</span>
      </div>
    </>
  );
}
