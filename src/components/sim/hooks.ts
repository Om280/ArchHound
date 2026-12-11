import { useEffect, useRef, useState } from 'react';
import { clock, onFrame } from '../../scene/clock';
import { buildRunView, type RunView } from '../../scene/runData';
import type { ControllerId, ScenarioConfig } from '../../sim/types';
import { runOne, tune } from '../../worker/client';

/** playback time, re-rendered at `hz` (DOM readouts don't need 60 fps) */
export function useTick(hz = 10) {
  const [t, setT] = useState(clock.t);
  useEffect(() => {
    let acc = 0;
    let last = clock.t;
    return onFrame((now, dt) => {
      acc += dt;
      if (acc >= 1 / hz || (now !== last && Math.abs(now - last) > 0.5)) {
        acc = 0;
        setT(now);
      }
      last = now;
    });
  }, [hz]);
  return t;
}

/** run every compared controller in the worker pool whenever the scenario changes */
export function useRuns(config: ScenarioConfig, compare: ControllerId[]) {
  const [runs, setRuns] = useState<Partial<Record<ControllerId, RunView>>>({});
  const [loading, setLoading] = useState(true);
  const [timerInterval, setTimerInterval] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const req = useRef(0);
  const key = JSON.stringify(config) + compare.join();
  useEffect(() => {
    const id = ++req.current;
    setLoading(true);
    const h = setTimeout(async () => {
      try {
        let interval = 3;
        if (compare.includes('timer')) interval = (await tune(config)).interval;
        const res = await Promise.all(compare.map((c) => runOne(config, c, interval)));
        if (id !== req.current) return; // a newer request superseded this one
        const next: Partial<Record<ControllerId, RunView>> = {};
        res.forEach((r) => (next[r.controller] = buildRunView(r)));
        setRuns(next);
        setTimerInterval(compare.includes('timer') ? interval : null);
        setError(null);
        clock.duration = config.duration;
      } catch (e) {
        if (id === req.current) setError(String(e));
      } finally {
        if (id === req.current) setLoading(false);
      }
    }, 120);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { runs, loading, timerInterval, error };
}

export function useReducedMotion() {
  const [r, setR] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)');
    const f = () => setR(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return r;
}

/** flips to true once web fonts load, so canvas text redraws in the real mono face */
export function useFontsReady() {
  const [r, setR] = useState(false);
  useEffect(() => void document.fonts.ready.then(() => setR(true)), []);
  return r;
}

export function useMedia(q: string) {
  const [r, setR] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => setR(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return r;
}
