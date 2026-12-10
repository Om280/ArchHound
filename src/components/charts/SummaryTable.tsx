import { useMemo, useState } from 'react';
import type { Summary } from '../../sim/batch';
import { CONTROLLERS } from '../../sim/controllers';
import { fmt } from '../../lib/format';

const COLS: { k: keyof Summary; h: string; d: number; scale?: number }[] = [
  { k: 'n', h: 'trials', d: 0 },
  { k: 'recoveryRate', h: 'recovery %', d: 1, scale: 100 },
  { k: 'ttcMean', h: 'mean TTC s', d: 2 },
  { k: 'ttcMedian', h: 'median TTC s', d: 2 },
  { k: 'ttcP90', h: 'p90 TTC s', d: 2 },
  { k: 'firingsPerClear', h: 'firings / clear', d: 2 },
  { k: 'airMean', h: 'op. air Nm³', d: 3 },
  { k: 'airCalibration', h: 'calib. air Nm³ (one-off)', d: 3 },
  { k: 'locErrorMean', h: 'loc. err mean m', d: 2 },
  { k: 'locErrorMedian', h: 'loc. err median m', d: 2 },
];

export function SummaryTable({ summary }: { summary: Summary[] }) {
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
  return (
    <div className="overflow-x-auto rounded-md border border-ink-700">
      <table className="w-full min-w-[920px] border-collapse font-mono text-xs">
        <thead>
          <tr className="border-b border-ink-700 text-left text-ink-300">
            <th className="px-3 py-2 font-medium">controller</th>
            {COLS.map((c) => (
              <th key={c.k} className="px-3 py-2 text-right font-medium" aria-sort={sort?.k === c.k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                <button className="hover:text-ink-100" onClick={() => setSort({ k: c.k, dir: sort?.k === c.k && sort.dir === 1 ? -1 : 1 })}>
                  {c.h}
                  {sort?.k === c.k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.controller} className="border-b border-ink-800 last:border-0">
              <td className="whitespace-nowrap px-3 py-2 text-ink-100">
                <span className="mr-2 inline-block h-2 w-2 rounded-sm" style={{ background: `var(--c-${s.controller})` }} />
                {CONTROLLERS.find((c) => c.id === s.controller)?.short}
              </td>
              {COLS.map((c) => (
                <td key={c.k} className="num px-3 py-2 text-right text-ink-100">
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
