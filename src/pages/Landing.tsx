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
        <Honest />
      </main>
      <Footer />
    </MotionConfig>
  );
}

const NOTES = [
  {
    k: 'It is a reduced-order model.',
    v: 'Wall waves, arches and discharge use simple physical laws, not DEM or FEM, so thousands of trials run in seconds. Good for comparing control strategies; not for sizing a real plant.',
  },
  {
    k: 'Every run is reproducible.',
    v: 'The seed is in the URL. Same seed, same arch, same noise, same result, in any browser.',
  },
  {
    k: 'ArchHound does not always win.',
    v: 'With two dead sensors and heavy noise it cannot hear the arch, falls back to the load cell and has to guess; firing every cannon is faster there. Fire-all also matches it on median time in several other presets and uses less air in all of them.',
  },
  {
    k: 'There is a harsher mode.',
    v: 'Realistic mode adds correlated and spiky sensor noise, wave-speed drift after calibration, uneven cannons, arches that only partly break or re-form, and a sluggish load cell. Its numbers are kept separate from the idealised ones.',
  },
];

function Honest() {
  return (
    <section aria-labelledby="limits" className="container-page section-y">
      <div className="grid gap-6 border-t border-ink-700 pt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <Reveal>
          <motion.h2 variants={item} id="limits" className={h2Cls}>
            What to keep in mind
          </motion.h2>
          <motion.div variants={item} className="mt-8 flex flex-wrap gap-3">
            <button className={btnGhost} onClick={() => navigate('/sim', { preset: 'clean', seed: 1, real: 1 })}>
              Try Realistic mode <ArrowRight {...ic(16)} />
            </button>
            <button className={btnGhost} onClick={() => navigate('/sim', { preset: 'failure', seed: 1 })}>
              See the failure case
            </button>
          </motion.div>
        </Reveal>
        <Reveal as="ul" className="divide-y divide-ink-700">
          {NOTES.map((n) => (
            <motion.li key={n.k} variants={item} className="py-5 first:pt-0">
              <p className="max-w-[65ch] text-base leading-relaxed text-pretty text-ink-300">
                <strong className="font-medium text-ink-100">{n.k}</strong> {n.v}
              </p>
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
