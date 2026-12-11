import { useState } from 'react';
import type { Summary, TrialRow } from '../../sim/batch';
import { CONTROLLERS } from '../../sim/controllers';
import { fmt } from '../../lib/format';
import { useWidth } from '../../lib/useWidth';
import { ChartCard, SHAPE_PATH } from './ui';

const q = (s: number[], p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
const jit = (i: number) => (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1; // deterministic 0..1

/** time to clear per controller: strip of trials, p5-p95 whisker, IQR box, median bar, mean diamond */
export function TtcDistribution({ rows, summary, n, realism }: { rows: TrialRow[]; summary: Summary[]; n: number; realism?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hot, setHot] = useState<string | null>(null);
  const rowH = 52;
  const m = { l: 88, r: 14, t: 8, b: 30 };
  const H = m.t + m.b + rowH * summary.length;
  const ids = summary.map((s) => s.controller);
  const vals = ids.map((id) => rows.filter((r) => r.controller === id).map((r) => r.timeToClear).sort((a, b) => a - b));
  const max = Math.max(1, ...vals.map((v) => v[v.length - 1] ?? 0));
  const step = [1, 2, 5, 10, 20, 50].find((s) => max / s <= 6) ?? 50;
  const top = Math.ceil(max / step) * step;
  const x = (v: number) => m.l + (v / top) * (w - m.l - m.r);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const hs = summary.find((s) => s.controller === hot);
  return (
    <ChartCard title="Time to clear, every trial" unit="s, blockage onset to sustained recovery" file="time-to-clear" n={n} realism={realism}>
      <div ref={ref} className="min-w-0 overflow-hidden">
        <svg data-chart width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Distribution of time to clear per controller" style={{ display: 'block' }}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} stroke="var(--ink-700)" strokeWidth={1} />
              <text x={x(t)} y={H - 12} textAnchor="middle" fontSize={11} fill="var(--ink-500)" fontFamily="var(--font-mono)">
                {t}
              </text>
            </g>
          ))}
          {summary.map((s, i) => {
            const v = vals[i];
            const cy = m.t + rowH * i + rowH / 2;
            const c = `var(--c-${s.controller})`;
            const label = CONTROLLERS.find((k) => k.id === s.controller)?.short;
            const trialRows = rows.filter((r) => r.controller === s.controller);
            return (
              <g key={s.controller} onMouseEnter={() => setHot(s.controller)} onMouseLeave={() => setHot(null)} opacity={hot && hot !== s.controller ? 0.45 : 1}>
                <rect x={0} y={cy - rowH / 2} width={w} height={rowH} fill="transparent" />
                <path d={SHAPE_PATH(s.controller)} transform={`translate(6 ${cy})`} fill={c} />
                <text x={m.l - 8} y={cy + 4} textAnchor="end" fontSize={11} fill="var(--ink-300)" fontFamily="var(--font-mono)">
                  {label}
                </text>
                {trialRows.map((r, k) => (
                  <circle key={k} cx={x(r.timeToClear)} cy={cy + (jit(r.trial * 7 + i) - 0.5) * (rowH - 22)} r={2} fill={r.recovered ? c : 'none'} stroke={c} strokeWidth={r.recovered ? 0 : 1} opacity={0.35} />
                ))}
                {v.length > 0 && (
                  <>
                    <line x1={x(q(v, 0.05))} x2={x(q(v, 0.95))} y1={cy} y2={cy} stroke={c} strokeWidth={1} />
                    <rect x={x(q(v, 0.25))} y={cy - 7} width={Math.max(1, x(q(v, 0.75)) - x(q(v, 0.25)))} height={14} rx={2} fill="none" stroke={c} strokeWidth={1.5} />
                    <line x1={x(q(v, 0.5))} x2={x(q(v, 0.5))} y1={cy - 9} y2={cy + 9} stroke={c} strokeWidth={2} />
                    <path d={`M${x(s.ttcMean)} ${cy - 5}l4 5l-4 5l-4-5z`} fill="var(--ink-900)" stroke={c} strokeWidth={1.5} />
                  </>
                )}
                <title>{`${label}: median ${fmt(s.ttcMedian)} s, mean ${fmt(s.ttcMean)} s, p90 ${fmt(s.ttcP90)} s`}</title>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="num mt-3 min-h-8 text-2xs text-ink-300 text-pretty">
        {hs ? `${CONTROLLERS.find((k) => k.id === hs.controller)?.label}: median ${fmt(hs.ttcMedian)} s · mean ${fmt(hs.ttcMean)} s · p90 ${fmt(hs.ttcP90)} s` : 'Box = quartiles, bar = median, diamond = mean, whisker = p5 to p95. Hollow dots never recovered (censored at run end).'}
      </p>
    </ChartCard>
  );
}
