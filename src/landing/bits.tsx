import { animate, motion, useInView, useReducedMotion, type Variants } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';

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

export const MicroLabel = ({ n, children }: { n?: string; children: ReactNode }) => (
  <p className="font-mono text-[11px] tracking-[0.14em] text-ink-300 uppercase">
    {n && <span className="text-[#878e9c]">{n} / </span>}
    {children}
  </p>
);

/** Counts up to `value` once on screen; plain text under reduced motion. */
export function CountUp({ value, digits = 0, className }: { value: number; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || !Number.isFinite(value)) return;
    if (reduce || !inView) {
      el.textContent = value.toFixed(digits);
      return;
    }
    const c = animate(0, value, { duration: 0.9, ease: EXPO, onUpdate: (v) => (el.textContent = v.toFixed(digits)) });
    return () => c.stop();
  }, [value, digits, inView, reduce]);
  return (
    <span ref={ref} className={className}>
      {Number.isFinite(value) ? value.toFixed(digits) : '–'}
    </span>
  );
}

export const btnPrimary =
  'inline-flex h-11 items-center gap-2 rounded-full bg-ink-100 px-5 text-sm font-medium text-ink-950 transition-[transform,background-color] duration-150 ease-out hover:bg-white active:scale-[0.97]';
export const btnGhost =
  'inline-flex h-11 items-center gap-2 rounded-full border border-ink-700 bg-ink-950/60 px-5 text-sm text-ink-100 backdrop-blur-sm transition-[transform,border-color] duration-150 ease-out hover:border-ink-500 active:scale-[0.97]';
