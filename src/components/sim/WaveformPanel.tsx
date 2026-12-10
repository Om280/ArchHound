import { useEffect, useRef } from 'react';
import { lastAt, type RunView } from '../../scene/runData';
import { CONTROLLERS } from '../../sim/controllers';
import { useTick } from './hooks';

/** oscilloscope view of the latest recorded wall waveforms, with picked arrival times */
export function WaveformPanel({ rv }: { rv?: RunView }) {
  const t = useTick(10);
  const i = rv ? lastAt(rv.waves, t) : -1;
  const w = rv && i >= 0 ? rv.waves[i] : null;
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio);
      const W = c.clientWidth;
      const H = c.clientHeight;
      c.width = W * dpr;
      c.height = H * dpr;
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      g.clearRect(0, 0, W, H);
      if (!w || !rv) return;
      const n = w.waveforms.length;
      const len = w.waveforms[0]?.length ?? 1;
      const lane = H / n;
      const left = 34;
      const X = (j: number) => left + (j / (len - 1)) * (W - left - 4);
      // time grid every 1 ms
      g.strokeStyle = '#1c2028';
      g.fillStyle = '#5b6270';
      g.font = '9px JetBrains Mono, monospace';
      const msTotal = (len / w.fs) * 1000;
      const t0ms = w.t0 * 1000;
      for (let ms = Math.ceil(t0ms); ms <= t0ms + msTotal; ms++) {
        const x = X(((ms - t0ms) / msTotal) * (len - 1));
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, H);
        g.stroke();
      }
      w.waveforms.forEach((wf, m) => {
        const alive = rv.cfg.sensors[m]?.alive !== false;
        const mid = lane * (m + 0.5);
        let peak = 1e-6;
        for (const v of wf) peak = Math.max(peak, Math.abs(v));
        const scale = (lane * 0.42) / peak;
        g.fillStyle = alive ? '#a3a9b5' : '#ff5d5d';
        g.fillText(`S${m + 1}`, 4, mid + 3);
        g.strokeStyle = alive ? '#8a93a6' : '#3a2a2e';
        g.lineWidth = 1;
        g.beginPath();
        wf.forEach((v, j) => (j ? g.lineTo(X(j), mid - v * scale) : g.moveTo(X(j), mid - v * scale)));
        g.stroke();
        const a = w.arrivals[m];
        if (alive && Number.isFinite(a)) {
          const x = X((a - w.t0) * w.fs);
          g.strokeStyle = '#ffb547';
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(x, mid - lane * 0.45);
          g.lineTo(x, mid + lane * 0.45);
          g.stroke();
        }
      });
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [w, rv]);
  const label = rv ? CONTROLLERS.find((c) => c.id === rv.run.controller)?.short : '';
  return (
    <section aria-label="Sensor waveforms" className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
      <header className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-medium">Wall waveforms</h2>
        <span className="num truncate text-[10px] text-ink-500">
          {w ? `${label} · cannon ${w.cannon + 1} · ${w.t.toFixed(2)} s` : `${label ?? ''} · no recording yet`}
        </span>
      </header>
      <canvas ref={cv} className="h-44 w-full rounded-md bg-ink-950" role="img" aria-label="Waveform per sensor with picked arrival times in amber" />
      <p className="num mt-1.5 text-[10px] leading-relaxed text-ink-500">
        {w
          ? `${(w.waveforms[0].length / w.fs * 1000).toFixed(1)} ms window from the shot, ${(w.fs / 1000).toFixed(0)} kHz. Amber = picked arrival.`
          : 'This controller does not record wall waveforms, or none yet.'}
      </p>
    </section>
  );
}
