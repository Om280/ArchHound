import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Summary } from '../../sim/batch';
import { CONTROLLERS } from '../../sim/controllers';
import { fmt } from '../../lib/format';
import { ChartCard, Tip, cursor, grid, tick } from './ui';

const short = (id: string) => CONTROLLERS.find((c) => c.id === id)?.short ?? id;

/** one bar per controller, labelled on the axis and with its value; non-finite values (controller does not localize) are dropped */
export function BarMetric({ title, unit, file, n, realism, summary, get, d = 2, domainMax, onCSV }: { title: string; unit: string; file: string; n: number; realism?: boolean; summary: Summary[]; get: (s: Summary) => number; d?: number; domainMax?: number; onCSV?: () => void }) {
  const data = summary.map((s) => ({ id: s.controller, name: short(s.controller), v: get(s) })).filter((x) => Number.isFinite(x.v));
  return (
    <ChartCard title={title} unit={unit} file={file} n={n} realism={realism} onCSV={onCSV}>
      {data.length ? (
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data} margin={{ top: 20, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} {...grid} />
            <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={grid} interval={0} />
            <YAxis tick={tick} tickLine={false} axisLine={false} domain={[0, domainMax ?? 'auto']} />
            <Tooltip cursor={cursor} content={<Tip unit={unit} d={d} />} />
            <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false}>
              {data.map((x) => (
                <Cell key={x.id} fill={`var(--c-${x.id})`} />
              ))}
              <LabelList dataKey="v" position="top" formatter={(v: unknown) => fmt(Number(v), d)} style={{ ...tick, fill: 'var(--ink-300)', fontSize: 10 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="py-16 text-center font-mono text-xs text-ink-500">No data for the selected controllers.</p>
      )}
    </ChartCard>
  );
}
