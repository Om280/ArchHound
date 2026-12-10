import { create } from 'zustand';

// One playback clock for every pane. `t` lives outside React (read it per frame);
// only the discrete bits (playing, speed) are in a zustand store so buttons re-render.
export const clock = { t: 0, duration: 60 };

interface ClockUI {
  playing: boolean;
  speed: number;
  setPlaying: (p: boolean) => void;
  setSpeed: (s: number) => void;
}
export const useClock = create<ClockUI>((set) => ({
  playing: true,
  speed: 1,
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed: Math.min(8, Math.max(0.25, speed)) }),
}));

export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];

type FrameCb = (t: number, dtReal: number) => void;
const subs = new Set<FrameCb>();
/** per-frame callback with the current playback time; returns an unsubscribe */
export function onFrame(cb: FrameCb) {
  subs.add(cb);
  ensureLoop();
  return () => {
    subs.delete(cb);
  };
}

export function seek(t: number) {
  clock.t = Math.min(clock.duration, Math.max(0, t));
}

let running = false;
let last = 0;
function ensureLoop() {
  if (running) return;
  running = true;
  last = performance.now();
  const step = (now: number) => {
    // rAF stops in hidden tabs, so the clock (and rendering) pauses with it
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const ui = useClock.getState();
    if (ui.playing) {
      clock.t += dt * ui.speed;
      if (clock.t >= clock.duration) {
        clock.t = clock.duration;
        ui.setPlaying(false);
      }
    }
    subs.forEach((f) => f(clock.t, dt));
    if (subs.size) requestAnimationFrame(step);
    else running = false;
  };
  requestAnimationFrame(step);
}
