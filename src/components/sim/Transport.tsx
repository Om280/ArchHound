import { Pause, Play, RotateCcw, SkipBack, SkipForward, StepBack, StepForward } from 'lucide-react';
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

const TICK_COLOR = { clear: 'var(--color-amber-400)', detect: 'var(--color-red-400)', recovered: 'var(--color-ok-400)', estimate: 'var(--color-teal-400)' } as const;
const I = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const;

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
    'grid h-8 w-8 shrink-0 place-items-center rounded-sm text-ink-300 transition-[transform,color,background-color] duration-150 hover:bg-ink-800 hover:text-ink-100 active:scale-[0.97]';
  return (
    <div className="surface flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 shadow-pop">
      <div className="flex items-center gap-1">
        <button className={btn} onClick={() => jumpEvent(runs[selected], -1)} aria-label="Previous event (Shift+Left)" title="Previous event (Shift+Left)">
          <SkipBack {...I} />
        </button>
        <button className={btn} onClick={() => stepFrame(-1)} aria-label="Step back one frame (Left)" title="Step back (Left)">
          <StepBack {...I} />
        </button>
        <button
          className={`${btn} bg-ink-100 text-ink-950 hover:bg-ink-300 hover:text-ink-950`}
          onClick={togglePlay}
          aria-label={playing ? 'Pause (Space)' : 'Play (Space)'}
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
        >
          {playing ? <Pause {...I} /> : <Play {...I} />}
        </button>
        <button className={btn} onClick={() => stepFrame(1)} aria-label="Step forward one frame (Right)" title="Step forward (Right)">
          <StepForward {...I} />
        </button>
        <button className={btn} onClick={() => jumpEvent(runs[selected], 1)} aria-label="Next event (Shift+Right)" title="Next event (Shift+Right)">
          <SkipForward {...I} />
        </button>
        <button className={btn} onClick={() => (seek(0), useClock.getState().setPlaying(true))} aria-label="Restart (R)" title="Restart (R)">
          <RotateCcw {...I} />
        </button>
      </div>
      <span className="num order-last w-16 shrink-0 text-xs text-ink-300 sm:order-none">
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
        className="relative order-last h-9 min-w-0 flex-1 basis-48 cursor-pointer touch-none select-none rounded-xs sm:order-none sm:basis-auto"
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
      <label className="ml-auto flex items-center gap-2 text-xs text-ink-500 sm:ml-0">
        <span className="sr-only sm:not-sr-only">Speed</span>
        <select
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="num h-8 rounded-xs border border-ink-700 bg-ink-850 px-2 text-xs text-ink-100"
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
