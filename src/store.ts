import { create } from 'zustand';
import { presetById } from './sim/presets';
import type { ControllerId, ScenarioConfig } from './sim/types';
import type { BatchResult } from './worker/client';
import { replaceParams } from './router';

// Shared app state. The scenario (preset + seed) is mirrored into the URL so a run is shareable.
interface AppState {
  presetId: string;
  seed: number;
  config: ScenarioConfig;
  /** controllers shown side by side in the simulator (1-4) */
  compare: ControllerId[];
  latestBatch: BatchResult | null;
  setPreset: (id: string) => void;
  setSeed: (seed: number) => void;
  /** edit the live config (blockage, sensors, ...); keeps preset/seed */
  editConfig: (fn: (c: ScenarioConfig) => void) => void;
  setCompare: (c: ControllerId[]) => void;
  setBatch: (b: BatchResult) => void;
}

const initial = new URLSearchParams(location.hash.split('?')[1]);
const initPreset = initial.get('preset') ?? 'clean';
const initSeed = Number(initial.get('seed') ?? 1) || 1;
const initReal = initial.get('real') === '1';

const make = (preset: string, seed: number, realism: boolean): ScenarioConfig => ({ ...presetById(preset).make(seed), realism });

export const useApp = create<AppState>((set, get) => ({
  presetId: initPreset,
  seed: initSeed,
  config: make(initPreset, initSeed, initReal),
  compare: ['fireAll', 'archhound'],
  latestBatch: null,
  setPreset: (id) => {
    set({ presetId: id, config: make(id, get().seed, !!get().config.realism) });
    replaceParams({ preset: id, seed: get().seed });
  },
  setSeed: (seed) => {
    set({ seed, config: make(get().presetId, seed, !!get().config.realism) });
    replaceParams({ preset: get().presetId, seed });
  },
  editConfig: (fn) => {
    const prev = !!get().config.realism;
    const c = structuredClone(get().config);
    fn(c);
    set({ config: c });
    // realistic mode is shareable: mirror it into the URL
    if (!!c.realism !== prev) replaceParams({ real: c.realism ? 1 : 0 });
  },
  setCompare: (compare) => set({ compare }),
  setBatch: (latestBatch) => set({ latestBatch }),
}));

export const controllerColor = (id: ControllerId) => `var(--c-${id})`;

// Links that change only the hash (landing CTAs, shared URLs pasted into an open tab) must update the scenario too.
// A missing param leaves the current value alone.
window.addEventListener('hashchange', () => {
  const q = new URLSearchParams(location.hash.split('?')[1]);
  const { presetId, seed, config } = useApp.getState();
  const preset = q.get('preset') ?? presetId;
  const sd = Number(q.get('seed') ?? seed) || seed;
  const real = q.has('real') ? q.get('real') === '1' : !!config.realism;
  if (preset === presetId && sd === seed && real === !!config.realism) return;
  useApp.setState({ presetId: preset, seed: sd, config: make(preset, sd, real) });
});
