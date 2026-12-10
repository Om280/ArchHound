import { useEffect, useRef } from 'react';
import { clock, onFrame, seek, SPEEDS, useClock } from '../../scene/clock';
import type { RunView } from '../../scene/runData';
import type { ControllerId } from '../../sim/types';
import { controllerColor } from '../../store';

export const FRAME = 0.05;

/** next/previous key event (clearing shot, detection, estimate, recovery) of a run */
export function jumpEvent(rv: RunView | undefined, dir: 1 | -1) {
  if (!rv) return;
  const t = clock.t;
  const marks = [...rv.ticks.map((x) => x.t), ...rv.states.map((s) => s.t)].sort((a, b) => a - b);
  const next = dir > 0 ? marks.find((m) => m > t + 1e-3) : [...marks].reverse().find((m) => m < t - 1e-3);
  if (next !== undefined) {
    useClock.getState().setPlaying(false);
    seek(next);
  }
}

export function stepFrame(dir: 1 | -1) {
  useClock.getState().setPlaying(false);
  seek(clock.t + dir * FRAME);
}

export function togglePlay() {
  const s = useClock.getState();
  if (!s.playing && clock.t >= clock.duration - 1e-6) seek(0);
  s.setPlaying(!s.playing);
}

const TICK_COLOR = { clear: '#ffb547', detect: '#ff5d5d', recovered: '#7ddc6f', estimate: '#2ee6c9' } as const;

export function Transport({ runs, order, selected }: { runs: Partial<Record<ControllerId, RunView>>; order: ControllerId[]; selected: ControllerId }) {
  const { playing, speed, setSpeed } = useClock();
  const bar = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  useEffect(
    () =>
      onFrame((t) => {
        if (head.current) head.current.style.left = `${(t / clock.duration) * 100}%`;
        if (time.current) time.current.textContent = t.toFixed(2).padStart(5, '0');
        bar.current?.setAttribute('aria-valuenow', t.toFixed(1));
      }),
    [],
  );
  const scrubTo = (e: React.PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * clock.duration);
  };
  const btn =
    'grid h-8 min-w-7 place-items-center rounded-md px-1 sm:min-w-8 sm:px-2 text-ink-300 transition-[transform,color,background-color] duration-150 hover:bg-ink-800 hover:text-ink-100 active:scale-[0.97]';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl sm:gap-x-3 border border-ink-700/60 bg-ink-900/80 px-3 py-2 backdrop-blur-md">
      <div className="flex items-center gap-0.5">
        <button className={btn} onClick={() => jumpEvent(runs[selected], -1)} aria-label="Previous event (Shift+Left)" title="Previous event (Shift+←)">
          <Icon d="M7 6v12M18 6l-8 6 8 6z" />
        </button>
        <button className={btn} onClick={() => stepFrame(-1)} aria-label="Step back one frame (Left)" title="Step back (←)">
          <Icon d="M15 6l-6 6 6 6" />
        </button>
        <button
          className={`${btn} bg-ink-100 !text-ink-950 hover:!bg-white`}
          onClick={togglePlay}
          aria-label={playing ? 'Pause (Space)' : 'Play (Space)'}
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
        >
          {playing ? <Icon d="M8 5v14M16 5v14" /> : <Icon d="M7 5l12 7-12 7z" fill />}
        </button>
        <button className={btn} onClick={() => stepFrame(1)} aria-label="Step forward one frame (Right)" title="Step forward (→)">
          <Icon d="M9 6l6 6-6 6" />
        </button>
        <button className={btn} onClick={() => jumpEvent(runs[selected], 1)} aria-label="Next event (Shift+Right)" title="Next event (Shift+→)">
          <Icon d="M17 6v12M6 6l8 6-8 6z" />
        </button>
        <button className={btn} onClick={() => (seek(0), useClock.getState().setPlaying(true))} aria-label="Restart (R)" title="Restart (R)">
          <Icon d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" />
        </button>
      </div>
      <span className="num w-[3.75rem] text-xs text-ink-300 sm:w-[4.5rem]">
        <span ref={time}>00.00</span> s
      </span>
      <div
        ref={bar}
        role="slider"
        tabIndex={0}
        aria-label="Playback time"
        aria-valuemin={0}
        aria-valuemax={clock.duration}
        aria-valuenow={0}
        className="relative order-last h-9 min-w-0 flex-[1_1_100%] cursor-pointer touch-none select-none sm:order-none sm:flex-1"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scrubTo(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && scrubTo(e)}
      >
        <div className="absolute inset-x-0 top-1/2 h-px bg-ink-700" />
        {order.map((id, row) => {
          const rv = runs[id];
          if (!rv) return null;
          const y = 4 + row * (26 / Math.max(1, order.length));
          return rv.ticks.map((tk, i) => (
            <span
              key={`${id}${i}`}
              className="absolute w-px"
              style={{
                left: `${(tk.t / clock.duration) * 100}%`,
                top: y,
                height: tk.kind === 'clear' ? 7 : 5,
                background: TICK_COLOR[tk.kind],
                opacity: id === selected ? 1 : 0.45,
              }}
            />
          ));
        })}
        {order.map((id, row) => (
          <span key={id} className="absolute -left-2 h-1 w-1 rounded-full" style={{ top: 6 + row * (26 / Math.max(1, order.length)), background: controllerColor(id) }} />
        ))}
        <div ref={head} className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-ink-100">
          <span className="absolute -top-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-ink-100" />
        </div>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-ink-500">
        <span className="sr-only sm:not-sr-only">Speed</span>
        <select
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="num rounded-md border border-ink-700 bg-ink-850 px-1.5 py-1 text-xs text-ink-100"
          aria-label="Playback speed (+/-)"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function Icon({ d, fill }: { d: string; fill?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
