import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../router';
import type { Summary } from '../sim/batch';
import { CONTROLLERS } from '../sim/controllers';
import { presetById } from '../sim/presets';
import { controllerColor } from '../store';
import { runBatch } from '../worker/client';
import { CountUp, MicroLabel, Reveal, btnGhost, item } from './bits';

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
    <section ref={ref} aria-labelledby="cmp" className="mx-auto flex min-h-dvh max-w-7xl flex-col justify-center px-5 py-28 sm:px-8">
      <Reveal>
        <motion.div variants={item}>
          <MicroLabel>Compared against</MicroLabel>
        </motion.div>
        <motion.h2 variants={item} id="cmp" className="mt-4 max-w-3xl text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.02] font-semibold tracking-[-0.03em]">
          ArchHound against four alternatives, on the same seeded scenarios.
        </motion.h2>
      </Reveal>
      <Reveal as="ul" className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {CONTROLLERS.map((c) => {
          const s = sum?.find((x) => x.controller === c.id);
          const [letter, name] = c.label.split(' · ');
          return (
            <motion.li key={c.id} variants={item} className="flex flex-col rounded-xl border border-ink-700/70 bg-ink-900/70 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#878e9c]">
                <i className="h-2 w-2 rounded-full" style={{ background: controllerColor(c.id) }} />
                {letter}
              </div>
              <h3 className="mt-3 text-base leading-snug font-medium">{name}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-300">{c.blurb}</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-ink-700/60 pt-3 font-mono text-[11px]">
                <div>
                  <dt className="text-[#878e9c]">median clear</dt>
                  <dd className="num mt-0.5 text-ink-100">{s ? <><CountUp value={s.ttcMedian} digits={2} /> s</> : '…'}</dd>
                </div>
                <div>
                  <dt className="text-[#878e9c]">shots / clear</dt>
                  <dd className="num mt-0.5 text-ink-100">{s ? <CountUp value={s.firingsPerClear} digits={1} /> : '…'}</dd>
                </div>
              </dl>
            </motion.li>
          );
        })}
      </Reveal>
      <div className="mt-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl font-mono text-[11px] leading-relaxed text-[#878e9c]" aria-live="polite">
          {sum
            ? `Computed live in your browser: ${TRIALS} seeded trials of the clean-wall preset, reduced-order model. A small sample, not the study.`
            : `Running ${TRIALS} seeded trials in your browser… ${Math.round((done / TRIALS) * 100)}%`}
        </p>
        <button className={btnGhost} onClick={() => navigate('/results')}>
          See the full results, including where ArchHound loses <span aria-hidden>→</span>
        </button>
      </div>
    </section>
  );
}
