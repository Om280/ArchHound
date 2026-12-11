import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { Summary } from '../../sim/batch';
import { CONTROLLERS } from '../../sim/controllers';
import { fmt } from '../../lib/format';
import { Marker, icon } from './ui';

const COLS: { k: keyof Summary; h: string; d: number; scale?: number }[] = [
  { k: 'n', h: 'Trials', d: 0 },
  { k: 'recoveryRate', h: 'Recovery %', d: 1, scale: 100 },
  { k: 'ttcMean', h: 'Mean TTC s', d: 2 },
  { k: 'ttcMedian', h: 'Median TTC s', d: 2 },
  { k: 'ttcP90', h: 'p90 TTC s', d: 2 },
  { k: 'firingsPerClear', h: 'Firings / clear', d: 2 },
  { k: 'airMean', h: 'Op. air Nm³', d: 3 },
  { k: 'airCalibration', h: 'Calib. air Nm³', d: 3 },
  { k: 'locErrorMean', h: 'Loc. err mean m', d: 2 },
  { k: 'locErrorMedian', h: 'Loc. err median m', d: 2 },
];

export function SummaryTable({ summary, mode }: { summary: Summary[]; mode: string }) {
  const [sort, setSort] = useState<{ k: keyof Summary; dir: 1 | -1 } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return summary;
    // NaN sorts last either way
    return [...summary].sort((a, b) => {
      const x = Number(a[sort.k]);
      const y = Number(b[sort.k]);
      if (!Number.isFinite(x)) return 1;
      if (!Number.isFinite(y)) return -1;
      return (x - y) * sort.dir;
    });
  }, [summary, sort]);
  const th = 'sticky top-0 z-10 border-b border-ink-700 bg-ink-850 px-3 py-2.5 font-medium';
  return (
    <div className="max-h-[28rem] overflow-auto rounded-md border border-ink-700">
      <table className="w-full min-w-[960px] border-separate border-spacing-0 font-mono text-xs">
        <caption className="sr-only">{mode} batch summary per controller. Column headers are buttons that sort the table.</caption>
        <thead>
          <tr className="text-left text-ink-300">
            <th scope="col" className={`${th} left-0 z-20 text-left`}>
              Controller
            </th>
            {COLS.map((c) => {
              const on = sort?.k === c.k;
              return (
                <th key={c.k} scope="col" className={`${th} text-right`} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button className={`inline-flex items-center justify-end gap-1 whitespace-nowrap rounded-xs transition-colors hover:text-ink-100 ${on ? 'text-ink-100' : ''}`} onClick={() => setSort({ k: c.k, dir: on && sort.dir === 1 ? -1 : 1 })}>
                    {c.h}
                    {on ? sort.dir === 1 ? <ArrowUp {...icon} size={14} /> : <ArrowDown {...icon} size={14} /> : <ChevronsUpDown {...icon} size={14} className="opacity-40" />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.controller} className="group">
              <th scope="row" className="sticky left-0 whitespace-nowrap border-b border-ink-700 bg-ink-900 px-3 py-2.5 text-left font-medium text-ink-100 group-last:border-b-0 group-hover:bg-ink-850">
                <span className="inline-flex items-center gap-2">
                  <Marker id={s.controller} />
                  {CONTROLLERS.find((c) => c.id === s.controller)?.short}
                </span>
              </th>
              {COLS.map((c) => (
                <td key={c.k} className="num border-b border-ink-700 px-3 py-2.5 text-right text-ink-100 group-last:border-b-0 group-hover:bg-ink-850">
                  {fmt(Number(s[c.k]) * (c.scale ?? 1), c.d)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
