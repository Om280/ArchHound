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

export const useApp = create<AppState>((set, get) => ({
  presetId: initPreset,
  seed: initSeed,
  config: presetById(initPreset).make(initSeed),
  compare: ['fireAll', 'archhound'],
  latestBatch: null,
  setPreset: (id) => {
    set({ presetId: id, config: presetById(id).make(get().seed) });
    replaceParams({ preset: id, seed: get().seed });
  },
  setSeed: (seed) => {
    set({ seed, config: presetById(get().presetId).make(seed) });
    replaceParams({ preset: get().presetId, seed });
  },
  editConfig: (fn) => {
    const c = structuredClone(get().config);
    fn(c);
    set({ config: c });
  },
  setCompare: (compare) => set({ compare }),
  setBatch: (latestBatch) => set({ latestBatch }),
}));

export const controllerColor = (id: ControllerId) => `var(--c-${id})`;
