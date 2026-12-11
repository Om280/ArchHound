import { useEffect, useRef } from 'react';
import { cssVar, useTheme } from '../theme';

// A short fading wave behind the mouse, like a flexural wave running along a wall.
// Near any element marked `data-ripple-attract` the wave bends toward it and turns amber.
// Fine pointers only (touch devices get tap-to-pulse from SensorFieldBackground); off under reduced motion.

const LIFE = 0.55; // s a trail point lives
const REACH = 180; // px around an attractor where the trail bends

export function CursorRipple() {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const amber = cssVar(theme === 'dark' ? '--amber-400' : '--amber-500');
    const trail = cssVar('--ink-500');
    const pts: { x: number; y: number; t: number }[] = [];
    let raf = 0;
    let dpr = 1;
    let attract: DOMRect[] = [];
    const measure = () => (attract = [...document.querySelectorAll('[data-ripple-attract]')].map((el) => el.getBoundingClientRect()));
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = innerWidth * dpr;
      cv.height = innerHeight * dpr;
      measure();
    };

    const draw = () => {
      raf = 0;
      const t = performance.now() / 1000;
      while (pts.length && t - pts[0].t > LIFE) pts.shift();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (pts.length < 2) return;
      let arc = 0;
      let prev: { x: number; y: number } | null = null;
      ctx.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        arc += len;
        // nearest attractor: pull toward its centre and brighten
        let near = 0, cx = 0, cy = 0;
        for (const r of attract) {
          const ex = Math.max(r.left - b.x, 0, b.x - r.right), ey = Math.max(r.top - b.y, 0, b.y - r.bottom);
          const k = Math.max(0, 1 - Math.hypot(ex, ey) / REACH);
          if (k > near) (near = k), (cx = r.left + r.width / 2), (cy = r.top + r.height / 2);
        }
        const life = 1 - (t - b.t) / LIFE;
        const amp = (2.5 + 4 * near) * life;
        const wob = Math.sin(arc * 0.12 - t * 18) * amp;
        const x = b.x - (dy / len) * wob + (cx - b.x) * near * 0.08;
        const y = b.y + (dx / len) * wob + (cy - b.y) * near * 0.08;
        if (prev) {
          ctx.strokeStyle = near > 0.05 ? amber : trail;
          ctx.globalAlpha = Math.max(0, near > 0.05 ? (0.3 + 0.55 * near) * life : 0.4 * life);
          ctx.lineWidth = 1 + near * 0.8;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        prev = { x, y };
      }
      if (!document.hidden) raf = requestAnimationFrame(draw);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pts.push({ x: e.clientX, y: e.clientY, t: performance.now() / 1000 });
      if (pts.length > 64) pts.shift();
      if (!raf) raf = requestAnimationFrame(draw);
    };
    resize();
    addEventListener('resize', resize);
    addEventListener('scroll', measure, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('scroll', measure);
      removeEventListener('pointermove', onMove);
    };
  }, [theme]);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 h-full w-full" style={{ zIndex: 40 }} />;
}
