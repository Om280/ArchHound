import type { ControllerId, ScenarioConfig } from '../sim/types';

export type Req =
  | { id: number; type: 'run'; cfg: ScenarioConfig; controller: ControllerId; timerInterval: number }
  | { id: number; type: 'trials'; cfg: ScenarioConfig; controllers: ControllerId[]; from: number; to: number; timerInterval: number }
  | { id: number; type: 'tune'; cfg: ScenarioConfig };

export type Res = { id: number; ok: true; data: unknown } | { id: number; ok: false; error: string };
