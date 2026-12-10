import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { seek, useClock } from '../../scene/clock';
import { CONTROLLERS } from '../../sim/controllers';
import { PRESETS, presetById } from '../../sim/presets';
import type { ControllerId, ScenarioConfig } from '../../sim/types';
import { controllerColor, useApp } from '../../store';

const CONE_MID = 5.6;
const placeCannons = (n: number) => Array.from({ length: n }, (_, i) => ({ theta: (2 * Math.PI * i) / n - Math.PI / 4 + 0.0001, s: CONE_MID }));
const placeSensors = (m: number) =>
  Array.from({ length: m }, (_, i) => ({ at: { theta: Math.atan2(Math.sin((2 * Math.PI * i) / m), Math.cos((2 * Math.PI * i) / m)), s: i % 2 ? 6.4 : 3.3 }, alive: true }));

/** the edits a share link must carry on top of preset + seed */
const edits = (c: ScenarioConfig) => ({ blockages: c.blockages, cannons: c.cannons, sensors: c.sensors, fill: c.fill, excitation: c.excitation, noise: c.wave.noise });
type Edits = ReturnType<typeof edits>;

export function applySharedEdits() {
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  const p = new URLSearchParams(qs);
  const raw = p.get('cfg');
  if (!raw) return;
  try {
    const e = JSON.parse(raw) as Edits;
    useApp.getState().editConfig((c) => {
      if (Array.isArray(e.blockages)) c.blockages = e.blockages.slice(0, 2);
      if (Array.isArray(e.cannons) && e.cannons.length >= 2 && e.cannons.length <= 8) c.cannons = e.cannons;
      if (Array.isArray(e.sensors) && e.sensors.length >= 3 && e.sensors.length <= 12) c.sensors = e.sensors;
      if (typeof e.fill === 'number') c.fill = Math.min(0.95, Math.max(0.2, e.fill));
      if (e.excitation === 'passive' || e.excitation === 'interrogation') c.excitation = e.excitation;
      if (typeof e.noise === 'number') c.wave.noise = Math.min(0.2, Math.max(0, e.noise));
    });
  } catch {
    /* malformed link: ignore the edits, keep preset + seed */
  }
  p.delete('cfg'); // never leave cfg in the live hash, or it would outlive a preset change
  history.replaceState(null, '', `#${path}?${p.toString()}`);
}

const field = 'rounded-md border border-ink-700 bg-ink-850 px-2 py-1 text-xs text-ink-100';
const chip = 'rounded-md border px-2 py-1 text-xs transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97]';

export function ScenarioPanel({ maxCompare }: { maxCompare: number }) {
  const { presetId, seed, config, compare, setPreset, setSeed, editConfig, setCompare } = useApp();
  const [copied, setCopied] = useState(false);
  const restart = () => {
    seek(0);
    useClock.getState().setPlaying(true);
  };
  const share = async () => {
    const base = `${location.origin}${location.pathname}#/sim?preset=${presetId}&seed=${seed}`;
    const ref = presetById(presetId).make(seed);
    const e = edits(config);
    const url = JSON.stringify(e) === JSON.stringify(edits(ref)) ? base : `${base}&cfg=${encodeURIComponent(JSON.stringify(e))}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      prompt('Copy this link', url);
    }
  };
  const toggleCtrl = (id: ControllerId) => {
    if (compare.includes(id)) compare.length > 1 && setCompare(compare.filter((c) => c !== id));
    else if (compare.length < maxCompare) setCompare(CONTROLLERS.map((c) => c.id).filter((c) => c === id || compare.includes(c)));
  };
  return (
    <section aria-label="Scenario" className="grid gap-4 rounded-xl border border-ink-700/60 bg-ink-900/60 p-3 text-xs">
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium">Scenario</h2>
        <ModelInfo />
      </header>

      <Group label="Preset · keys 1-5">
        <div className="grid gap-1">
          {PRESETS.map((p, i) => (
            <button
              key={p.id}
              onClick={() => (setPreset(p.id), restart())}
              aria-pressed={p.id === presetId}
              title={p.blurb}
              className={`${chip} flex items-center justify-between text-left ${
                p.id === presetId ? 'border-ink-300 bg-ink-800 text-ink-100' : 'border-ink-700/60 text-ink-300 hover:border-ink-500'
              }`}
            >
              <span>{p.name}</span>
              <span className="num text-[10px] text-ink-500">{i + 1}</span>
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] leading-snug text-ink-500">{presetById(presetId).blurb}</p>
      </Group>

      <Group label="Seed">
        <div className="flex gap-1.5">
          <input
            type="number"
            min={1}
            value={seed}
            onChange={(e) => Number(e.target.value) > 0 && (setSeed(Math.floor(Number(e.target.value))), seek(0))}
            className={`${field} num w-20`}
            aria-label="Random seed"
          />
          <button className={`${chip} border-ink-700/60 text-ink-300 hover:border-ink-500`} onClick={() => (setSeed(1 + Math.floor(Math.random() * 99999)), restart())}>
            Randomize
          </button>
          <button className={`${chip} ml-auto border-ink-700/60 text-ink-300 hover:border-ink-500`} onClick={share} aria-live="polite">
            {copied ? 'Copied' : 'Share link'}
          </button>
        </div>
      </Group>

      <Group label={`Controllers · up to ${maxCompare}`}>
        <div className="flex flex-wrap gap-1">
          {CONTROLLERS.map((c) => {
            const on = compare.includes(c.id);
            return (
              <button
                key={c.id}
                onClick={() => toggleCtrl(c.id)}
                aria-pressed={on}
                title={c.blurb}
                className={`${chip} flex items-center gap-1.5 ${on ? 'border-ink-500 bg-ink-800 text-ink-100' : 'border-ink-700/60 text-ink-500 hover:text-ink-300'}`}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? controllerColor(c.id) : 'var(--color-ink-700)' }} />
                {c.short}
              </button>
            );
          })}
        </div>
      </Group>

      <Group label="Excitation">
        <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Excitation mode">
          {(['interrogation', 'passive'] as const).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={config.excitation === m}
              onClick={() => editConfig((c) => void (c.excitation = m))}
              className={`${chip} capitalize ${config.excitation === m ? 'border-ink-300 bg-ink-800 text-ink-100' : 'border-ink-700/60 text-ink-300'}`}
            >
              {m}
            </button>
          ))}
        </div>
      </Group>

      <div className="grid grid-cols-2 gap-3">
        <Stepper label="Cannons" value={config.cannons.length} min={2} max={8} onChange={(n) => editConfig((c) => void (c.cannons = placeCannons(n)))} />
        <Stepper label="Sensors" value={config.sensors.length} min={3} max={12} onChange={(m) => editConfig((c) => void (c.sensors = placeSensors(m)))} />
      </div>
      <Group label="Sensor health · click to fail">
        <div className="flex flex-wrap gap-1">
          {config.sensors.map((s, i) => (
            <button
              key={i}
              onClick={() => editConfig((c) => void (c.sensors[i].alive = !c.sensors[i].alive))}
              aria-pressed={s.alive}
              aria-label={`Sensor ${i + 1} ${s.alive ? 'alive' : 'dead'}`}
              className={`${chip} num w-9 ${s.alive ? 'border-ink-700/60 text-ink-300' : 'border-red-400/60 text-red-400 line-through'}`}
            >
              S{i + 1}
            </button>
          ))}
        </div>
      </Group>
      <Slider label="Sensor noise" value={config.wave.noise} min={0} max={0.15} step={0.005} fmt={(v) => v.toFixed(3)} onChange={(v) => editConfig((c) => void (c.wave.noise = v))} />
      <Slider label="Fill level" value={config.fill} min={0.2} max={0.95} step={0.05} fmt={(v) => `${Math.round(v * 100)} %`} onChange={(v) => editConfig((c) => void (c.fill = v))} />
      <p className="text-[11px] leading-snug text-ink-500">
        Click the hopper wall to move the blockage. Shift-click to place a second one.
      </p>
    </section>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="num text-[10px] uppercase tracking-wider text-ink-500">{label}</div>
      {children}
    </div>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const b = 'grid h-7 w-7 place-items-center rounded-md border border-ink-700/60 text-ink-300 transition-transform duration-150 active:scale-[0.97] disabled:opacity-40';
  return (
    <Group label={label}>
      <div className="flex items-center gap-1.5">
        <button className={b} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label.toLowerCase()}`}>
          −
        </button>
        <span className="num w-6 text-center text-sm" aria-live="polite">
          {value}
        </span>
        <button className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label.toLowerCase()}`}>
          +
        </button>
      </div>
    </Group>
  );
}

/** commits on release so the worker isn't flooded while dragging */
function Slider({ label, value, min, max, step, fmt, onChange }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="grid gap-1.5">
      <span className="flex justify-between">
        <span className="num text-[10px] uppercase tracking-wider text-ink-500">{label}</span>
        <span className="num text-[11px] text-ink-300">{fmt(v)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={() => v !== value && onChange(v)}
        onKeyUp={() => v !== value && onChange(v)}
        className="w-full accent-[var(--color-amber-400)]"
      />
    </label>
  );
}

function ModelInfo() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', close);
    addEventListener('keydown', close);
    return () => (removeEventListener('pointerdown', close), removeEventListener('keydown', close));
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="num rounded-full border border-amber-400/40 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-400 transition-transform duration-150 active:scale-[0.97]"
      >
        Reduced-order model ⓘ
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="About the model"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-8 z-30 w-72 rounded-xl border border-ink-700 bg-ink-900/95 p-3 text-[11px] leading-relaxed text-ink-300 shadow-2xl backdrop-blur-md"
          >
            <p className="mb-2 text-ink-100">A reduced-order model, not DEM or FEM.</p>
            <p className="mb-1.5">
              <span className="text-ink-100">Modelled:</span> flexural wave travel along the wall (geodesic paths, fill-dependent speed, attenuation, dispersion), sensor noise, jitter
              and mounting offsets, extra delay and damping on paths near an arch, probabilistic arch breaking by shot energy and distance, first-order discharge
              dynamics, load-cell noise, tank recharge.
            </p>
            <p className="mb-1.5">
              <span className="text-ink-100">Not modelled:</span> particle mechanics, real arch formation, wall modes and reflections, multi-path, air-blast flow.
            </p>
            <p>The particles in the 3D view are illustration only; they follow the simulated discharge.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
