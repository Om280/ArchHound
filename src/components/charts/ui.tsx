import { useRef, useState, type ReactNode } from 'react';
import { exportSvgPng } from '../../lib/export';
import { caption } from '../../lib/format';

export const btn =
  'inline-flex items-center gap-2 rounded-md border border-ink-700 bg-ink-850 px-3 py-1.5 font-mono text-xs text-ink-100 transition-[background-color,transform] duration-150 hover:bg-ink-800 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none';
export const btnPrimary =
  'inline-flex items-center gap-2 rounded-md bg-amber-400 px-4 py-2 font-mono text-xs font-medium text-ink-950 transition-[background-color,transform] duration-150 hover:bg-amber-500 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none';
export const field = 'rounded-md border border-ink-700 bg-ink-900 px-2.5 py-1.5 font-mono text-xs text-ink-100';

export function Progress({ value, label }: { value: number | null; label?: string }) {
  if (value === null) return null;
  return (
    <div role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-4">
      <div className="mb-1 flex justify-between font-mono text-[11px] text-ink-300">
        <span>{label ?? 'running'}</span>
        <span className="num">{Math.round(value * 100)}%</span>
      </div>
      <div className="h-1 overflow-hidden rounded bg-ink-800">
        <div className="h-full bg-amber-400 transition-[width] duration-200" style={{ width: `${value * 100}%` }} />
      </div>
    </div>
  );
}

export function Panel({ title, sub, children, className = '' }: { title?: string; sub?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-ink-700 bg-ink-900 p-4 md:p-5 ${className}`}>
      {title && (
        <header className="mb-4">
          <h2 className="text-base font-medium text-ink-100">{title}</h2>
          {sub && <p className="mt-1 text-sm text-ink-300">{sub}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

export function ChartCard({ title, unit, file, n, children, onCSV }: { title: string; unit: string; file: string; n: number; children: ReactNode; onCSV?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState('');
  return (
    <div className="min-w-0 rounded-lg border border-ink-700 bg-ink-900 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-ink-100">{title}</h3>
          <p className="num text-[11px] text-ink-500">{unit}</p>
        </div>
        <div className="flex gap-1.5">
          {onCSV && (
            <button className={btn} onClick={onCSV} aria-label={`Export ${title} as CSV`}>
              CSV
            </button>
          )}
          <button
            className={btn}
            aria-label={`Export ${title} as PNG`}
            onClick={() =>
              ref.current && exportSvgPng(ref.current, `${file}.png`, `${title} (${unit})`, caption(n)).then(() => setErr(''), (e) => setErr(String(e.message)))
            }
          >
            PNG
          </button>
        </div>
      </div>
      <div ref={ref}>{children}</div>
      {err && <p className="mt-2 font-mono text-[11px] text-red-400">{err}</p>}
      <p className="num mt-3 text-[10px] text-ink-500">{caption(n)}</p>
    </div>
  );
}

export function Legend({ items }: { items: { id: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-ink-300">
      {items.map((c) => (
        <li key={c.id} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: `var(--c-${c.id})` }} />
          {c.label}
        </li>
      ))}
    </ul>
  );
}

export const tick = { fontFamily: 'JetBrains Mono, monospace', fontSize: 10, fill: '#a3a9b5' };

export function Tip({ active, payload, label, unit, d = 2 }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: { name?: string } }[]; label?: string | number; unit: string; d?: number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-ink-700 bg-ink-950 px-2.5 py-1.5 font-mono text-[11px] text-ink-100">
      {label !== undefined && <div className="mb-1 text-ink-300">{label}</div>}
      {payload.map((p, i) => (
        <div key={i}>
          {p.name && p.name !== 'v' ? `${p.name}: ` : ''}
          {Number.isFinite(p.value) ? Number(p.value).toFixed(d) : '—'} {unit}
        </div>
      ))}
    </div>
  );
}
