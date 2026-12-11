import { ArrowRight, FlaskConical, GitFork } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { CursorRipple, SensorFieldBackground } from '../fx';
import { navigate } from '../router';
import { MicroLabel, Reveal, btnGhost, btnPrimary, h2Cls, ic, item } from '../landing/bits';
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
        <Honest />
      </main>
      <Footer />
    </MotionConfig>
  );
}

const HONEST = [
  {
    k: 'Reduced-order model',
    v: 'Waves, arches and flow are simplified physics, not DEM or FEM. It is built to compare control strategies, not to predict a specific plant.',
  },
  {
    k: 'Seeded and reproducible',
    v: 'Every run has a seed in its URL. The same seed gives the same arch, the same noise and the same result, in any browser.',
  },
  {
    k: 'A known limitation',
    v: 'With two dead sensors and heavy noise, ArchHound cannot hear the arch, falls back to the load cell and guesses. Firing every cannon clears faster there, and it stays a strong baseline elsewhere too: it often matches ArchHound on median time and uses less air.',
  },
];

function Honest() {
  return (
    <section aria-labelledby="honest" className="container-page section-y flex min-h-dvh flex-col justify-center">
      <Reveal>
        <motion.div variants={item}>
          <MicroLabel>Honest by design</MicroLabel>
        </motion.div>
        <motion.h2 variants={item} id="honest" className={h2Cls}>
          What this simulator is, and where it falls short.
        </motion.h2>
      </Reveal>
      <Reveal className="mt-12 grid border-t border-ink-700 md:grid-cols-3">
        {HONEST.map((h, i) => (
          <motion.div key={h.k} variants={item} className={`flex flex-col py-6 md:pr-8 ${i ? 'border-t border-ink-700 md:border-t-0 md:border-l md:pl-8' : ''}`}>
            <p className="num text-2xs text-ink-500">0{i + 1}</p>
            <h3 className="mt-2 text-lg font-medium tracking-[-0.01em]">{h.k}</h3>
            <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-pretty text-ink-300">{h.v}</p>
            {i === 2 && (
              <button onClick={() => navigate('/results')} className={`${link} mt-4`}>
                See it in the results <ArrowRight {...ic(14)} />
              </button>
            )}
          </motion.div>
        ))}
      </Reveal>
      <Reveal className="mt-6">
        <motion.div variants={item} className="surface grid gap-6 p-6 md:grid-cols-[1fr_auto] md:items-center md:gap-12 md:p-8">
          <div>
            <MicroLabel icon={<FlaskConical {...ic(16)} className="text-amber-400" />}>Two modes</MicroLabel>
            <h3 className="mt-3 text-lg font-medium tracking-[-0.01em] text-balance">Idealised by default. Realistic when you want the plant to fight back.</h3>
            <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-pretty text-ink-300">
              Every published result uses the idealised model. Switch on Realistic mode to add non-ideal plant effects: correlated sensor noise with impulsive
              spikes, wave speed that drifts after calibration, uneven cannon energy and valve latency, arches that partially break and re-form, and a load
              cell with lag and drift.
            </p>
            <p className="mt-3 font-mono text-2xs text-ink-500">Realistic mode: non-ideal plant effects, results are not comparable to idealised results.</p>
          </div>
          <button className={btnGhost} onClick={() => navigate('/sim', { preset: 'clean', seed: 1, real: 1 })}>
            Try Realistic mode <ArrowRight {...ic(16)} />
          </button>
        </motion.div>
      </Reveal>
    </section>
  );
}

const link =
  'inline-flex items-center gap-1.5 self-start text-sm font-medium text-ink-100 underline decoration-ink-500 underline-offset-4 transition-colors duration-150 hover:decoration-ink-100 [&_svg]:transition-transform hover:[&_svg]:translate-x-0.5';

function Footer() {
  return (
    <footer className="relative z-10 border-t border-ink-700 bg-ink-950/80 backdrop-blur-sm">
      <div className="container-page flex flex-col gap-6 py-12 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium">
            <img src="./favicon.svg" alt="" className="h-4 w-4" />
            ArchHound Simulator
          </p>
          <p className="mt-2 font-mono text-2xs text-ink-500">Built with React, three.js, react-three-fiber, motion and Web Workers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-6 sm:gap-3">
          <a href="https://github.com/Om280/ArchHound" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink-300 transition-colors duration-150 hover:text-ink-100 sm:px-3">
            <GitFork {...ic(16)} /> GitHub
          </a>
          <button className={btnPrimary} onClick={() => navigate('/sim', { preset: 'clean', seed: 1 })}>
            Open the simulator <ArrowRight {...ic(16)} />
          </button>
        </div>
      </div>
    </footer>
  );
}
