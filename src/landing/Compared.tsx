import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../router';
import type { Summary } from '../sim/batch';
import { CONTROLLERS } from '../sim/controllers';
import { presetById } from '../sim/presets';
import { controllerColor } from '../store';
import { runBatch } from '../worker/client';
import { CountUp, MicroLabel, Reveal, btnGhost, h2Cls, ic, item } from './bits';

const TRIALS = 20;
const ids = CONTROLLERS.map((c) => c.id);

/** The five controllers, with a small live Monte Carlo started when the section nears the viewport. */
export function Compared() {
  const ref = useRef<HTMLElement>(null);
  const [sum, setSum] = useState<Summary[] | null>(null);
  const [done, setDone] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    let alive = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        runBatch(presetById('clean').make(1), ids, TRIALS, (d) => alive && setDone(d)).then((b) => alive && setSum(b.summary));
      },
      { rootMargin: '600px' },
    );
    io.observe(el);
    return () => ((alive = false), io.disconnect());
  }, []);

  return (
    <section ref={ref} aria-labelledby="cmp" className="container-page section-y flex min-h-dvh flex-col justify-center">
      <Reveal>
        <motion.div variants={item}>
          <MicroLabel>Compared against</MicroLabel>
        </motion.div>
        <motion.h2 variants={item} id="cmp" className={h2Cls}>
          ArchHound against four alternatives, on the same seeded scenarios.
        </motion.h2>
      </Reveal>
      <Reveal as="ul" className="mt-12 grid auto-rows-fr gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-5">
        {CONTROLLERS.map((c) => {
          const s = sum?.find((x) => x.controller === c.id);
          const [letter, name] = c.label.split(' · ');
          return (
            <motion.li key={c.id} variants={item} className="surface flex flex-col p-5 sm:col-span-2 sm:[&:nth-child(5)]:col-start-2 lg:[&:nth-child(4)]:col-start-2 lg:[&:nth-child(5)]:col-start-auto xl:col-span-1 xl:[&:nth-child(4)]:col-start-auto">
              <div className="flex items-center gap-2 font-mono text-2xs tracking-[0.08em] text-ink-500 uppercase">
                <i className="h-2 w-2 rounded-full" style={{ background: controllerColor(c.id) }} />
                {letter}
              </div>
              <h3 className="mt-3 text-base leading-snug font-medium">{name}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-300">{c.blurb}</p>
              <dl className="mt-4 grid gap-2 border-t border-ink-700 pt-3 font-mono text-2xs">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink-500">median clear</dt>
                  <dd className="num text-sm text-ink-100">{s ? <><CountUp value={s.ttcMedian} digits={2} /><span className="ml-1 text-2xs text-ink-500">s</span></> : '…'}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink-500">shots per clear</dt>
                  <dd className="num text-sm text-ink-100">{s ? <CountUp value={s.firingsPerClear} digits={1} /> : '…'}</dd>
                </div>
              </dl>
            </motion.li>
          );
        })}
      </Reveal>
      <div className="mt-8 flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
        <p className="max-w-xl font-mono text-2xs leading-relaxed text-pretty text-ink-500" aria-live="polite">
          {sum
            ? `Computed live in your browser: ${TRIALS} seeded trials of the clean-wall preset, reduced-order model. A small sample, not the study.`
            : `Running ${TRIALS} seeded trials in your browser… ${Math.round((done / TRIALS) * 100)}%`}
        </p>
        <button className={btnGhost} onClick={() => navigate('/results')}>
          See the full results, including where ArchHound loses <ArrowRight {...ic(16)} />
        </button>
      </div>
    </section>
  );
}
