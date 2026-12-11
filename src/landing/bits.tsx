import { motion, type Variants } from 'motion/react';
import type { ReactNode } from 'react';

const EXPO = [0.16, 1, 0.3, 1] as const;

export const item: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EXPO } },
};

/** Staggered, short, interruptible entrance for a section's children (wrap each child in <motion.div variants={item}>). */
export function Reveal({ children, className, as = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'ul' }) {
  const M = as === 'ul' ? motion.ul : motion.div;
  return (
    <M className={className} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }} transition={{ staggerChildren: 0.06 }}>
      {children}
    </M>
  );
}

export const MicroLabel = ({ n, icon, children }: { n?: string; icon?: ReactNode; children: ReactNode }) => (
  <p className="flex items-center gap-2 font-mono text-2xs tracking-[0.08em] text-ink-300 uppercase">
    {icon}
    {n && <span className="text-ink-500">{n} /</span>}
    {children}
  </p>
);

/** lucide defaults for this site: stroke 1.75, sizes 14/16/18/20 only */
export const ic = (size: 14 | 16 | 18 | 20 = 16) => ({ size, strokeWidth: 1.75, 'aria-hidden': true as const });

/** A measured number, shown as is (no count-up: the values are data, not decoration). */
export const CountUp = ({ value, digits = 0, className }: { value: number; digits?: number; className?: string }) => (
  <span className={className}>{Number.isFinite(value) ? value.toFixed(digits) : '–'}</span>
);

/** every section h2 on the landing page */
export const h2Cls = 'max-w-3xl text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.04] font-semibold tracking-[-0.035em] text-balance';

export const btnPrimary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm py-2 bg-ink-100 px-5 text-sm font-medium text-ink-950 transition-[transform,background-color] duration-150 ease-out hover:bg-ink-300 active:scale-[0.97] [&_svg]:transition-transform hover:[&_svg]:translate-x-0.5';
export const btnGhost =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm py-2 border border-ink-700 bg-ink-900/70 px-5 text-sm font-medium text-ink-100 backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 ease-out hover:border-ink-500 hover:bg-ink-900 active:scale-[0.97] [&_svg]:transition-transform hover:[&_svg]:translate-x-0.5';
