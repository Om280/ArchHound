import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Summary } from '../../sim/batch';
import { CONTROLLERS } from '../../sim/controllers';
import { ChartCard, Tip, tick } from './ui';

const short = (id: string) => CONTROLLERS.find((c) => c.id === id)?.short ?? id;

/** one bar per controller; non-finite values (controller does not localize) are dropped */
export function BarMetric({ title, unit, file, n, summary, get, d = 2, domainMax, onCSV }: { title: string; unit: string; file: string; n: number; summary: Summary[]; get: (s: Summary) => number; d?: number; domainMax?: number; onCSV?: () => void }) {
  const data = summary.map((s) => ({ id: s.controller, name: short(s.controller), v: get(s) })).filter((x) => Number.isFinite(x.v));
  return (
    <ChartCard title={title} unit={unit} file={file} n={n} onCSV={onCSV}>
      {data.length ? (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="#2a2f3a" strokeWidth={0.5} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: '#2a2f3a' }} interval={0} />
            <YAxis tick={tick} tickLine={false} axisLine={false} domain={[0, domainMax ?? 'auto']} />
            <Tooltip cursor={{ fill: '#ffffff10' }} content={<Tip unit={unit} d={d} />} />
            <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
              {data.map((x) => (
                <Cell key={x.id} fill={`var(--c-${x.id})`} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="py-16 text-center font-mono text-xs text-ink-500">no data for the selected controllers</p>
      )}
    </ChartCard>
  );
}
