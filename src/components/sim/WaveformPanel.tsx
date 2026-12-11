import { useEffect, useRef } from 'react';
import { lastAt, type RunView } from '../../scene/runData';
import { CONTROLLERS } from '../../sim/controllers';
import { cssVar, useTheme } from '../../theme';
import { useFontsReady, useTick } from './hooks';

/** oscilloscope view of the latest recorded wall waveforms, with picked arrival times */
export function WaveformPanel({ rv }: { rv?: RunView }) {
  const t = useTick(10);
  const theme = useTheme();
  const fonts = useFontsReady();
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
      const col = { grid: cssVar('--ink-700'), label: cssVar('--ink-300'), trace: cssVar('--ink-300'), red: cssVar('--red-400'), amber: cssVar('--amber-400') };
      const n = w.waveforms.length;
      const len = w.waveforms[0]?.length ?? 1;
      const lane = H / n;
      const left = 32;
      const X = (j: number) => left + (j / (len - 1)) * (W - left - 4);
      // time grid every 1 ms
      g.strokeStyle = col.grid;
      g.lineWidth = 1;
      g.font = `11px ${cssVar('--font-mono')}`;
      const msTotal = (len / w.fs) * 1000;
      const t0ms = w.t0 * 1000;
      for (let ms = Math.ceil(t0ms); ms <= t0ms + msTotal; ms++) {
        const x = Math.round(X(((ms - t0ms) / msTotal) * (len - 1))) + 0.5;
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
        g.fillStyle = alive ? col.label : col.red;
        g.globalAlpha = 1;
        g.fillText(`S${m + 1}`, 4, mid + 4);
        g.strokeStyle = alive ? col.trace : col.red;
        g.globalAlpha = alive ? 0.85 : 0.35;
        g.lineWidth = 1;
        g.beginPath();
        wf.forEach((v, j) => (j ? g.lineTo(X(j), mid - v * scale) : g.moveTo(X(j), mid - v * scale)));
        g.stroke();
        g.globalAlpha = 1;
        const a = w.arrivals[m];
        if (alive && Number.isFinite(a)) {
          const x = X((a - w.t0) * w.fs);
          g.strokeStyle = col.amber;
          g.lineWidth = 2;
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
  }, [w, rv, theme, fonts]);
  const label = rv ? CONTROLLERS.find((c) => c.id === rv.run.controller)?.short : '';
  return (
    <section aria-label="Sensor waveforms" className="surface grid gap-3 p-4">
      <header className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 className="shrink-0 text-sm font-medium">Wall waveforms</h2>
        <span className="num truncate text-2xs text-ink-500">{w ? `${label} · cannon ${w.cannon + 1} · ${w.t.toFixed(2)} s` : (label ?? '')}</span>
      </header>
      <div className="relative">
        <canvas ref={cv} className="block h-44 w-full rounded-md border border-ink-700 bg-ink-850" role="img" aria-label="Waveform per sensor with picked arrival times in amber" />
        {!w && (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-xs text-pretty text-ink-500">
            {rv ? 'No recording yet. This controller records wall waveforms only when it fires a pulse.' : 'Simulating…'}
          </p>
        )}
      </div>
      <p className="num text-2xs text-ink-500">
        {w ? `${((w.waveforms[0].length / w.fs) * 1000).toFixed(1)} ms window from the shot, ${(w.fs / 1000).toFixed(0)} kHz. Amber = picked arrival.` : 'Amber = picked arrival time.'}
      </p>
    </section>
  );
}
