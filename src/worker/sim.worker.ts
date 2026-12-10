/// <reference lib="webworker" />
import { runTrials, tuneTimer } from '../sim/batch';
import { runScenario } from '../sim/run';
import type { Req, Res } from './protocol';

self.onmessage = (e: MessageEvent<Req>) => {
  const req = e.data;
  let res: Res;
  try {
    if (req.type === 'run') res = { id: req.id, ok: true, data: runScenario(req.cfg, req.controller, { record: true, timerInterval: req.timerInterval }) };
    else if (req.type === 'trials') res = { id: req.id, ok: true, data: runTrials(req.cfg, req.controllers, req.from, req.to, req.timerInterval) };
    else res = { id: req.id, ok: true, data: tuneTimer(req.cfg) };
  } catch (err) {
    res = { id: req.id, ok: false, error: String(err) };
  }
  (self as unknown as Worker).postMessage(res);
};
