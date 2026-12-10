import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Summary } from '../../sim/batch';
import type { ControllerId } from '../../sim/types';
import { CONTROLLERS } from '../../sim/controllers';
import { ChartCard, Tip, tick } from './ui';

export interface SweepPoint {
  v: number;
  summary: Summary[];
}
export type Metric = { label: string; unit: string; get: (s: Summary) => number; d: number };

export function SweepChart({ points, controllers, metric, xLabel, calibration, n, onCSV, file }: { points: SweepPoint[]; controllers: ControllerId[]; metric: Metric; xLabel: string; calibration: boolean; n: number; onCSV: () => void; file: string }) {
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
      <ChartCard title={title} unit={metric.unit} file={file} n={n} onCSV={onCSV}>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="#2a2f3a" strokeWidth={0.5} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: '#2a2f3a' }} />
            <YAxis tick={tick} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: '#ffffff10' }} content={<Tip unit={metric.unit} d={metric.d} />} />
            <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={64} isAnimationActive={false}>
              {data.map((x) => (
                <Cell key={x.id} fill={`var(--c-${x.id})`} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    );
  }
  const data = points.map((p) => ({ x: p.v, ...Object.fromEntries(controllers.map((c) => [c, val(p, c)])) }));
  return (
    <ChartCard title={title} unit={`${metric.unit} vs ${xLabel}`} file={file} n={n} onCSV={onCSV}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="#2a2f3a" strokeWidth={0.5} />
          <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} ticks={points.map((p) => p.v)} tick={tick} tickLine={false} axisLine={{ stroke: '#2a2f3a' }} />
          <YAxis tick={tick} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip unit={metric.unit} d={metric.d} />} />
          {controllers.map((c) => (
            <Line key={c} dataKey={c} name={CONTROLLERS.find((k) => k.id === c)?.short} stroke={`var(--c-${c})`} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, stroke: '#111317' }} isAnimationActive={false} connectNulls={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
