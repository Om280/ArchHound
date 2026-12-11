import { ArrowRight, GitFork } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { CursorRipple, SensorFieldBackground } from '../fx';
import { navigate } from '../router';
import { Reveal, btnGhost, h2Cls, ic, item } from '../landing/bits';
import { Compared } from '../landing/Compared';
import { Hero } from '../landing/Hero';
import { Story } from '../landing/Story';
import { escalationRecording, mainRecording, type Rec } from '../landing/recording';

export default function Landing() {
  const [main, setMain] = useState<Rec | null>(null);
  const [esc, setEsc] = useState<Rec | null>(null);
  useEffect(() => {
    let alive = true;
    mainRecording().then((r) => alive && setMain(r));
    escalationRecording().then((r) => alive && setEsc(r));
    return () => void (alive = false);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <SensorFieldBackground />
      <CursorRipple />
      <main className="relative z-10">
        <Hero rec={main} />
        {main && esc ? <Story main={main} esc={esc} /> : <div className="h-dvh" aria-busy="true" />}
        <Compared />
        <Strengths />
      </main>
      <Footer />
    </MotionConfig>
  );
}

// every figure is from the 200-trial clean-wall batch in the README (idealised mode) unless it says otherwise
const STRENGTHS = [
  { v: '0.75 s', k: 'median time to clear', d: 'On a clean wall it confirms the arch from the wall before the load cell can. Fire-all needs 1.70 s, a tuned timer 4.65 s.' },
  { v: '0.14 m', k: 'localization error', d: 'Calibration teaches it this vessel. Without calibration the same method misses by about 2 m.' },
  { v: '−40%', k: 'shots per clear vs fire-all', d: '2.9 shots per clear, against 4.7 for fire-all and 12.2 for a timer. Less hammering on the vessel.' },
  { v: '5.5×', k: 'faster with two arches (realistic)', d: 'Fire-all empties every tank into the first arch and waits 24.7 s for air. ArchHound aims at each one and clears in 4.45 s.' },
];

function Strengths() {
  return (
    <section aria-labelledby="strengths" className="container-page section-y">
      <div className="grid gap-6 border-t border-ink-700 pt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <Reveal>
          <motion.h2 variants={item} id="strengths" className={h2Cls}>
            Why aiming beats spraying
          </motion.h2>
          <motion.p variants={item} className="mt-4 max-w-md text-base leading-relaxed text-pretty text-ink-300">
            It beats the tuned timer and the uncalibrated single-cannon strategy on median time to clear in every preset, idealised and realistic.
          </motion.p>
          <motion.div variants={item} className="mt-8 flex flex-wrap gap-3">
            <button className={btnGhost} onClick={() => navigate('/about')}>
              What ArchHound is <ArrowRight {...ic(16)} />
            </button>
            <button className={btnGhost} onClick={() => navigate('/sim', { preset: 'two', seed: 1, real: 1 })}>
              Watch two arches, realistic
            </button>
          </motion.div>
        </Reveal>
        <Reveal as="ul" className="grid gap-x-10 sm:grid-cols-2">
          {STRENGTHS.map((s) => (
            <motion.li key={s.k} variants={item} className="border-b border-ink-700 py-6 first:pt-0 sm:[&:nth-child(2)]:pt-0">
              <p className="num text-4xl leading-none tracking-tight text-ink-100">{s.v}</p>
              <p className="mt-2 text-sm font-medium text-ink-100">{s.k}</p>
              <p className="mt-2 max-w-[42ch] text-sm leading-relaxed text-pretty text-ink-300">{s.d}</p>
            </motion.li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="relative z-10 border-t border-ink-700 bg-ink-950/80 backdrop-blur-sm">
      <div className="container-page flex flex-col gap-4 py-8 text-sm text-ink-500 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2">
          <img src="./favicon.svg" alt="" className="h-4 w-4" />
          <span className="text-ink-300">ArchHound Simulator</span>
          <span aria-hidden="true">·</span>
          reduced-order model, seeded and open source
        </p>
        <a
          href="https://github.com/Om280/ArchHound"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-2 text-ink-300 underline decoration-ink-700 underline-offset-4 transition-colors duration-150 hover:text-ink-100 hover:decoration-ink-500"
        >
          <GitFork {...ic(16)} /> Source on GitHub
        </a>
      </div>
    </footer>
  );
}
