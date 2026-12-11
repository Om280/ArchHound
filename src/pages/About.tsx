import { ArrowRight } from 'lucide-react';
import { navigate } from '../router';
import { btnGhost, btnPrimary, ic } from '../landing/bits';

// Each topic told twice: once for anyone, once for an engineer. Figures match the code (src/sim) and the README results.
const TOPICS: { id: string; title: string; plain: string[]; tech: string[] }[] = [
  {
    id: 'problem',
    title: 'The problem',
    plain: [
      'Factories store powders and grains (cement, flour, coal, plastic pellets) in big funnels called hoppers. Sometimes the material jams near the narrow bottom and forms a bridge, like a stone arch, and nothing comes out.',
      'Plants fix this with air cannons bolted to the funnel wall: tanks that blast a short burst of compressed air to knock the jam loose. Today they are fired on a timer or all at once, without knowing where the jam actually is.',
    ],
    tech: [
      'Arching (bridging) occurs when a cohesive bulk solid forms a stable, load-bearing dome across the converging section of a hopper, stopping mass flow at the outlet.',
      'Air cannons (blasters) are the common remedy. Standard practice is open-loop: fire in sequence on a fixed interval, or fire every unit once a discharge sensor reports low flow. Both spend compressed air on cannons far from the arch and add cyclic impact load to the vessel.',
    ],
  },
  {
    id: 'idea',
    title: 'The idea',
    plain: [
      'ArchHound works out where the jam is, fires the one cannon best placed to break it, then checks that material is flowing again. If not, it learns from the miss and tries the next best option.',
      'Think of a mechanic who listens to an engine to find the noisy part before reaching for a tool, instead of hitting every part with a hammer.',
    ],
    tech: [
      'A closed-loop controller with six stages: CALIBRATE, SENSE, LOCALIZE, ACTUATE, MEASURE, ADAPT. It uses the cannons themselves as acoustic sources and wall-mounted vibration sensors as receivers, turning the existing actuators into an active inspection system.',
      'The plant here has 4 cannons and 6 sensors on a cylinder-plus-cone vessel. All decisions come from the posterior over arch position, and the discharge load cell closes the loop.',
    ],
  },
  {
    id: 'calibrate',
    title: '1 · Calibrate: learn the vessel',
    plain: [
      'When the hopper is running normally, each cannon fires a few tiny, harmless puffs. Sensors on the wall record when the vibration arrives. From that, ArchHound learns how fast sound travels through this particular steel wall, and how each sensor is mounted.',
      'This is done once, when the system is set up.',
    ],
    tech: [
      'Each cannon fires 8 low-energy known pulses. Arrival times come from an envelope matched filter (complex Gabor template, 4 kHz centre, 50 kHz sampling, parabolic sub-sample peak, SNR gate of 6).',
      'A least-squares fit recovers the flexural wave speed plus per-sensor and per-cannon timing offsets. On the clean preset it learns 1974 m/s against a true 1980 m/s, and stores every cannon-to-sensor arrival as a no-blockage baseline.',
    ],
  },
  {
    id: 'sense',
    title: '2 · Sense: notice the jam early',
    plain: [
      'A scale under the outlet measures how much is flowing out. The moment the flow starts to drop, ArchHound sends one round of tiny test puffs through the wall and listens.',
      'If the echoes clearly show a jam, it acts straight away instead of waiting for the flow to stay low for a full second.',
    ],
    tech: [
      'The shared detection rule for every controller is load-cell flow below 60% of nominal for 1 s. ArchHound additionally probes when flow first dips below 85%.',
      'A probe is one interrogation round of pilot pulses. The early path fires only if the wall evidence against a no-blockage fit exceeds Δχ² = 20, a gate taken from the measured no-signature evidence distribution.',
    ],
  },
  {
    id: 'localize',
    title: '3 · Localize: find where it is',
    plain: [
      'A jam pressing on the wall slows down and weakens vibrations that pass near it, a bit like how a hand on a drum changes its sound. By comparing every cannon-to-sensor path with what it learned during calibration, ArchHound sees which paths got slower and pins down where the jam is.',
    ],
    tech: [
      'Geodesic path lengths are computed on the unrolled cylinder and the cone sector, minimized over the seam. Per-path excess delays (measured minus calibrated baseline) are fitted on a 48 × 28 grid over the wall.',
      'For each grid point a robust two-pass least-squares fit estimates delay amplitude and a common offset, with a 3σ residual cap. The result is a posterior map of arch position. Median first-guess error on the clean wall is about 0.14 m.',
    ],
  },
  {
    id: 'actuate',
    title: '4 · Actuate: fire the right cannon',
    plain: [
      'ArchHound picks the cannon most likely to break the jam from where it thinks the jam is, and fires only that one. If it is unsure, it fires the best two.',
    ],
    tech: [
      'Each cannon is scored by expected break probability, integrated over the posterior. The top cannon fires alone if its probability is at least 0.7; otherwise the top two fire. A safety limit allows at most one shot per cannon per tank recharge.',
    ],
  },
  {
    id: 'measure',
    title: '5 · Measure and 6 · Adapt: check, then learn',
    plain: [
      'After firing, it waits a moment and checks the scale. If material is flowing again, the job is done. If not, it takes the miss as a clue: the jam is probably not where that cannon could reach. It updates its guess, listens again, and moves on to the next best option.',
    ],
    tech: [
      'MEASURE waits 1.5 s and tests flow above 80% of nominal. Time to clear is scored from arch onset to the start of sustained recovery (above 80% for 3 s).',
      'ADAPT down-weights the posterior where the failed shot should have worked (a Bayesian miss update), re-interrogates, and escalates: the best two cannons on the updated map, then every cannon from the fourth attempt.',
    ],
  },
  {
    id: 'simulator',
    title: 'What this simulator is',
    plain: [
      'A virtual hopper in your browser. You can create jams, add sensor noise, kill sensors, and watch ArchHound and four other strategies handle the exact same situation side by side.',
      'Every run has a number (a seed) in the link, so anyone who opens the same link sees the same jam and the same result.',
    ],
    tech: [
      'A reduced-order, seeded model written in TypeScript and run in Web Workers: Gabor-pulse wall waves with dispersion and attenuation, a probabilistic arch-break model per shot, and first-order discharge dynamics. Keyed random streams give every controller bit-identical noise and break rolls.',
      'Idealised mode is the reference model. Realistic mode adds correlated noise and spikes, wave-speed drift, cannon and valve variation, partial breaks and re-arching, and a lagging load cell. The Lab runs 200-trial Monte Carlo batches and parameter sweeps.',
    ],
  },
];

export default function About() {
  return (
    <main className="container-page pt-28 pb-24">
      <header className="max-w-3xl">
        <h1 className="text-[clamp(2.2rem,4.6vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance">What ArchHound is</h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-pretty text-ink-300">
          A controller that listens to a hopper wall to find where material has jammed, then fires the one air cannon that can clear it. Every part is
          explained twice below: in plain words, and in engineering terms.
        </p>
        <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {TOPICS.map((t) => (
            <a key={t.id} href={`#/about`} onClick={(e) => (e.preventDefault(), document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth' }))} className="text-ink-300 underline decoration-ink-700 underline-offset-4 transition-colors hover:text-ink-100 hover:decoration-ink-500">
              {t.title.replace(/\d · /g, '')}
            </a>
          ))}
        </nav>
      </header>

      <div className="mt-16 hidden grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,4fr)] gap-10 border-b border-ink-700 pb-3 font-mono text-2xs text-ink-500 lg:grid">
        <span />
        <span>In plain words</span>
        <span>In engineering terms</span>
      </div>
      {TOPICS.map((t) => (
        <section key={t.id} id={t.id} aria-labelledby={`${t.id}-h`} className="grid scroll-mt-24 gap-6 border-b border-ink-700 py-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,4fr)] lg:gap-10">
          <h2 id={`${t.id}-h`} className="text-xl font-semibold tracking-[-0.02em] text-balance">
            {t.title}
          </h2>
          <div>
            <p className="mb-2 font-mono text-2xs text-ink-500 lg:hidden">In plain words</p>
            {t.plain.map((p, i) => (
              <p key={i} className="mt-3 max-w-[60ch] text-base leading-relaxed text-pretty text-ink-100 first:mt-0">
                {p}
              </p>
            ))}
          </div>
          <div>
            <p className="mb-2 font-mono text-2xs text-ink-500 lg:hidden">In engineering terms</p>
            {t.tech.map((p, i) => (
              <p key={i} className="mt-3 max-w-[60ch] text-sm leading-relaxed text-pretty text-ink-300 first:mt-0">
                {p}
              </p>
            ))}
          </div>
        </section>
      ))}

      <div className="mt-12 flex flex-col gap-3 sm:flex-row">
        <button className={btnPrimary} onClick={() => navigate('/sim', { preset: 'clean', seed: 1, demo: 1 })}>
          Watch the guided demo <ArrowRight {...ic(16)} />
        </button>
        <button className={btnGhost} onClick={() => navigate('/results')}>
          See the results
        </button>
      </div>
    </main>
  );
}
