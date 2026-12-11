import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../router';
import type { Summary } from '../sim/batch';
import { CONTROLLERS } from '../sim/controllers';
import { presetById } from '../sim/presets';
import { controllerColor } from '../store';
import { runBatch } from '../worker/client';
import { CountUp, Reveal, btnGhost, h2Cls, ic, item } from './bits';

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
    <section ref={ref} aria-labelledby="cmp" className="container-page section-y">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <Reveal>
          <motion.h2 variants={item} id="cmp" className={h2Cls}>
            Four other ways to run the same cannons
          </motion.h2>
          <motion.p variants={item} className="mt-4 max-w-md text-base leading-relaxed text-pretty text-ink-300">
            Each one sees the same scenarios, the same random draws and the same load-cell detection rule, and the timer is tuned on its own seeds. Only
            ArchHound works out where the arch is before it fires, so it can aim one cannon where the others spray several.
          </motion.p>
          <motion.div variants={item} className="mt-8">
            <button className={btnGhost} onClick={() => navigate('/results')}>
              See the full results <ArrowRight {...ic(16)} />
            </button>
          </motion.div>
        </Reveal>
        <Reveal>
          <motion.div variants={item} className="surface overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <caption className="sr-only">Controllers compared, with live results from {TRIALS} clean-wall trials</caption>
              <thead>
                <tr className="border-b border-ink-700 font-mono text-2xs text-ink-500">
                  <th scope="col" className="py-3 pr-3 pl-5 font-normal">Controller</th>
                  <th scope="col" className="py-3 pr-3 font-normal">How it decides</th>
                  <th scope="col" className="py-3 pr-3 text-right font-normal whitespace-nowrap">Median clear</th>
                  <th scope="col" className="py-3 pr-5 text-right font-normal whitespace-nowrap">Shots / clear</th>
                </tr>
              </thead>
              <tbody>
                {CONTROLLERS.map((c) => {
                  const s = sum?.find((x) => x.controller === c.id);
                  const [letter, name] = c.label.split(' · ');
                  const ours = c.id === 'archhound';
                  return (
                    <tr key={c.id} className={`border-b border-ink-700 last:border-0 ${ours ? 'bg-ink-850' : ''}`}>
                      <th scope="row" className="py-3.5 pr-3 pl-5 align-top font-medium">
                        <span className="flex items-baseline gap-2.5">
                          <i className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: controllerColor(c.id) }} />
                          <span>
                            <span className="num mr-1.5 text-2xs text-ink-500">{letter}</span>
                            {name.replace(' → ', ', then ')}
                          </span>
                        </span>
                      </th>
                      <td className="py-3.5 pr-3 align-top text-ink-300">{c.blurb}</td>
                      <td className="num py-3.5 pr-3 text-right align-top">
                        {s ? <><CountUp value={s.ttcMedian} digits={2} /><span className="ml-0.5 text-ink-500">s</span></> : <span className="text-ink-500">…</span>}
                      </td>
                      <td className="num py-3.5 pr-5 text-right align-top">{s ? <CountUp value={s.firingsPerClear} digits={1} /> : <span className="text-ink-500">…</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </motion.div>
          <p className="mt-3 font-mono text-2xs leading-relaxed text-pretty text-ink-500" aria-live="polite">
            {sum
              ? `${TRIALS} clean-wall trials, run in your browser just now. A quick sample; the Results page has the 200-trial study.`
              : `Running ${TRIALS} trials in your browser… ${Math.round((done / TRIALS) * 100)}%`}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
