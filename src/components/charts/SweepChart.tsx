import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Summary } from '../../sim/batch';
import type { ControllerId } from '../../sim/types';
import { CONTROLLERS } from '../../sim/controllers';
import { fmt } from '../../lib/format';
import { SHAPE_PATH, ChartCard, Tip, cursor, grid, tick } from './ui';

export interface SweepPoint {
  v: number;
  summary: Summary[];
}
export type Metric = { label: string; unit: string; get: (s: Summary) => number; d: number };

// a distinct dash per line as a second non-colour cue
const DASH: Record<string, string | undefined> = { timer: '2 4', fireAll: '8 4', nominal: '1 3', archhound: undefined, ablation: '10 3 2 3' };

const makeDot = (id: string) =>
  function ShapeDot(p: { cx?: number; cy?: number; value?: unknown; index?: number }) {
    if (p.cx === undefined || p.cy === undefined || p.value === null || p.value === undefined) return <g key={p.index} />;
    return <path key={p.index} d={SHAPE_PATH(id)} transform={`translate(${p.cx} ${p.cy})`} fill={`var(--c-${id})`} stroke="var(--ink-900)" strokeWidth={1.5} />;
  };

export function SweepChart({ points, controllers, metric, xLabel, calibration, n, realism, onCSV, file }: { points: SweepPoint[]; controllers: ControllerId[]; metric: Metric; xLabel: string; calibration: boolean; n: number; realism?: boolean; onCSV: () => void; file: string }) {
  const val = (p: SweepPoint, id: string) => {
    const s = p.summary.find((x) => x.controller === id);
    const v = s ? metric.get(s) : NaN;
    return Number.isFinite(v) ? v : null;
  };
  const title = `${metric.label} vs ${xLabel.toLowerCase()}`;
  if (calibration) {
    const data = [
      { name: 'Off (no-cal)', id: 'ablation', v: val(points[0], 'ablation') },
      { name: 'On (ArchHound)', id: 'archhound', v: val(points[0], 'archhound') },
    ];
    return (
      <ChartCard title={title} unit={metric.unit} file={file} n={n} realism={realism} onCSV={onCSV}>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 20, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} {...grid} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={grid} />
            <YAxis tick={tick} tickLine={false} axisLine={false} />
            <Tooltip cursor={cursor} content={<Tip unit={metric.unit} d={metric.d} />} />
            <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={64} isAnimationActive={false}>
              {data.map((x) => (
                <Cell key={x.id} fill={`var(--c-${x.id})`} />
              ))}
              <LabelList dataKey="v" position="top" formatter={(v: unknown) => fmt(Number(v), metric.d)} style={{ ...tick, fill: 'var(--ink-300)', fontSize: 10 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    );
  }
  const data = points.map((p) => ({ x: p.v, ...Object.fromEntries(controllers.map((c) => [c, val(p, c)])) }));
  return (
    <ChartCard title={title} unit={`${metric.unit} vs ${xLabel}`} file={file} n={n} realism={realism} onCSV={onCSV}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} {...grid} />
          <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} ticks={points.map((p) => p.v)} tick={tick} tickLine={false} axisLine={grid} />
          <YAxis tick={tick} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip unit={metric.unit} d={metric.d} />} />
          {controllers.map((c) => (
            <Line key={c} dataKey={c} name={CONTROLLERS.find((k) => k.id === c)?.short} stroke={`var(--c-${c})`} strokeWidth={2} strokeDasharray={DASH[c]} dot={makeDot(c)} activeDot={false} isAnimationActive={false} connectNulls={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
