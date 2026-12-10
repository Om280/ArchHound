import { MotionConfig, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { CursorRipple, SensorFieldBackground } from '../fx';
import { navigate } from '../router';
import { MicroLabel, Reveal, btnPrimary, item } from '../landing/bits';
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
    <section aria-labelledby="honest" className="mx-auto flex min-h-[70dvh] max-w-7xl flex-col justify-center px-5 py-24 sm:px-8">
      <Reveal>
        <motion.div variants={item}>
          <MicroLabel>Honest by design</MicroLabel>
        </motion.div>
        <motion.h2 variants={item} id="honest" className="mt-4 max-w-2xl text-[clamp(1.8rem,3.4vw,2.8rem)] leading-[1.05] font-semibold tracking-[-0.03em]">
          What this simulator is, and where it falls short.
        </motion.h2>
      </Reveal>
      <Reveal className="mt-12 grid border-t border-ink-700/70 md:grid-cols-3">
        {HONEST.map((h, i) => (
          <motion.div key={h.k} variants={item} className={`py-6 md:pr-8 ${i ? 'border-t border-ink-700/70 md:border-t-0 md:border-l md:pl-8' : ''}`}>
            <p className="font-mono text-[11px] text-[#878e9c]">0{i + 1}</p>
            <h3 className="mt-2 text-lg font-medium">{h.k}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-300">{h.v}</p>
            {i === 2 && (
              <button
                onClick={() => navigate('/results')}
                className="mt-4 text-sm text-ink-100 underline decoration-ink-500 underline-offset-4 transition-colors duration-150 hover:decoration-ink-100"
              >
                See it in the results
              </button>
            )}
          </motion.div>
        ))}
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="relative z-10 border-t border-ink-700/70">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <p className="text-sm font-medium">ArchHound Simulator</p>
          <p className="mt-1 font-mono text-[11px] text-[#878e9c]">Built with React, three.js, react-three-fiber, motion and Web Workers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* TODO: replace with the repository URL */}
          <a href="#" className="inline-flex h-11 items-center px-2 text-sm text-ink-300 transition-colors duration-150 hover:text-ink-100">
            GitHub
          </a>
          <button className={btnPrimary} onClick={() => navigate('/sim', { preset: 'clean', seed: 1 })}>
            Open the simulator <span aria-hidden>→</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
