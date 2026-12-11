import { useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Download, Image as ImageIcon } from 'lucide-react';
import { exportSvgPng } from '../../lib/export';
import { caption } from '../../lib/format';

const ICON = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const;
export const icon = ICON;

export const btn =
  'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-sm border border-ink-700 bg-ink-900 px-3 font-mono text-xs text-ink-100 transition-[background-color,border-color,transform] duration-150 hover:border-ink-500 hover:bg-ink-800 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';
export const btnSm = `${btn} !h-8 !px-2.5`;
export const btnPrimary =
  'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-sm bg-amber-400 px-4 font-mono text-xs font-medium text-ink-950 transition-[background-color,transform] duration-150 hover:bg-amber-500 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';
export const field = 'h-9 w-full rounded-xs border border-ink-700 bg-ink-900 px-3 font-mono text-xs text-ink-100 transition-colors duration-150 hover:border-ink-500';
export const micro = 'font-mono text-2xs uppercase tracking-[0.08em] text-ink-500';

/** One distinct mark per controller so colour is never the only cue (colour-blind safe, greyscale safe). */
const SHAPES: Record<string, string> = {
  timer: 'M-4-4h8v8h-8z', // square
  fireAll: 'M0-5L5 4h-10z', // triangle
  nominal: 'M0-4.5a4.5 4.5 0 1 0 .01 0z', // circle
  archhound: 'M0-5.5l5.5 5.5-5.5 5.5-5.5-5.5z', // diamond
  ablation: 'M-1.6-5h3.2v3.4h3.4v3.2h-3.4v3.4h-3.2v-3.4h-3.4v-3.2h3.4z', // plus
};
export const SHAPE_PATH = (id: string) => SHAPES[id] ?? SHAPES.nominal;

export function Marker({ id, size = 12, className = '' }: { id: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="-6 -6 12 12" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={SHAPE_PATH(id)} fill={`var(--c-${id})`} />
    </svg>
  );
}

export function Progress({ value, label }: { value: number | null; label?: string }) {
  if (value === null) return null;
  return (
    <div role="progressbar" aria-label={label ?? 'running'} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-4">
      <div className={`${micro} mb-2 flex justify-between`}>
        <span>{label ?? 'running'}</span>
        <span className="num">{Math.round(value * 100)}%</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-ink-800">
        <div className="h-full rounded-full bg-amber-400 transition-[width] duration-200" style={{ width: `${Math.max(2, value * 100)}%` }} />
      </div>
    </div>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 font-mono text-xs text-red-400">
      <AlertTriangle {...ICON} size={14} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Panel({ title, sub, action, children, className = '' }: { title?: string; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`surface p-4 md:p-6 ${className}`}>
      {title && (
        <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-medium tracking-tight text-ink-100 text-balance">{title}</h2>
            {sub && <p className="mt-1 max-w-[65ch] text-sm text-ink-300 text-pretty">{sub}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Idealised / Realistic tag shown wherever a number set is shown */
export function ModeTag({ realism }: { realism?: boolean }) {
  return (
    <span className={`inline-flex h-6 items-center rounded-full border px-2.5 font-mono text-2xs uppercase tracking-[0.08em] ${realism ? 'border-amber-600/60 text-amber-400' : 'border-ink-700 text-ink-300'}`}>
      {realism ? 'Realistic' : 'Idealised'}
    </span>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-9 rounded-sm border border-ink-700 bg-ink-800 p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={`rounded-xs px-3 font-mono text-xs transition-colors duration-150 ${value === o.v ? 'bg-ink-900 text-ink-100 shadow-card' : 'text-ink-500 hover:text-ink-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ChartCard({ title, unit, file, n, realism, children, onCSV }: { title: string; unit: string; file: string; n: number; realism?: boolean; children: ReactNode; onCSV?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const png = () => {
    if (!ref.current) return;
    setBusy(true);
    exportSvgPng(ref.current, `${file}-${realism ? 'realistic' : 'idealised'}.png`, `${title} (${unit})`, caption(n, realism)).then(
      () => setErr(''),
      (e) => setErr(String(e.message)),
    ).finally(() => setBusy(false));
  };
  return (
    <div className="surface flex h-full min-w-0 flex-col p-4 md:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-ink-100 text-balance">{title}</h3>
          <p className="num mt-1 text-2xs text-ink-500 text-pretty">{unit}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {onCSV && (
            <button className={btnSm} onClick={onCSV} aria-label={`Export ${title} as CSV`}>
              <Download {...ICON} size={14} />
              CSV
            </button>
          )}
          <button className={btnSm} onClick={png} disabled={busy} aria-label={`Export ${title} as PNG`}>
            <ImageIcon {...ICON} size={14} />
            PNG
          </button>
        </div>
      </div>
      <div ref={ref} className="min-w-0 flex-1">
        {children}
      </div>
      {err && <ErrorLine>{err}</ErrorLine>}
      <p className="num mt-4 border-t border-ink-700 pt-3 text-2xs text-ink-500">{caption(n, realism)}</p>
    </div>
  );
}

export function Legend({ items }: { items: { id: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-ink-300">
      {items.map((c) => (
        <li key={c.id} className="flex items-center gap-2">
          <Marker id={c.id} />
          {c.label}
        </li>
      ))}
    </ul>
  );
}

export const tick = { fontFamily: 'var(--font-mono)', fontSize: 11, fill: 'var(--ink-500)' };
export const grid = { stroke: 'var(--ink-700)', strokeWidth: 1 };
export const cursor = { fill: 'var(--ink-800)', fillOpacity: 0.6 };

export function Tip({ active, payload, label, unit, d = 2 }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: { name?: string } }[]; label?: string | number; unit: string; d?: number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-xs text-ink-100 shadow-pop">
      {label !== undefined && <div className="mb-1 text-ink-300">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="num">
          {p.name && p.name !== 'v' ? `${p.name}: ` : ''}
          {Number.isFinite(p.value) ? Number(p.value).toFixed(d) : '—'} {unit}
        </div>
      ))}
    </div>
  );
}
