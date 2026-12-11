import { useEffect, useRef } from 'react';
import { cssVar, useTheme } from '../theme';

// The pointer is a moving wave source. Every few pixels of travel it emits a wavefront that expands at a fixed
// speed and fades, so a slow sweep leaves nested rings and a fast flick piles them into a Mach cone: the same
// physics as a pulse running along the hopper wall. A reticle trails the pointer on a spring and, over a button
// or link, opens into corner brackets that lock onto it. Near `data-ripple-attract` elements (the hoppers) the
// wavefronts turn amber. Fine pointers only; off under reduced motion.

const C = 300; // px/s wavefront speed
const LIFE = 0.85; // s a wavefront lives
const SPACING = 22; // px of pointer travel per emitted wavefront
const MAX = 48;
const RET = 9; // reticle half-size at rest, px
const INTERACTIVE = 'a, button, [role="button"], input, select, textarea, label, summary';

type Ring = { x: number; y: number; t: number; amp: number; hot: boolean };

export function CursorRipple() {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const amber = cssVar(theme === 'dark' ? '--amber-400' : '--amber-500');
    const ink = cssVar('--ink-300');
    const faint = cssVar('--ink-500');
    const rings: Ring[] = [];
    let attract: DOMRect[] = [];
    let dpr = 1;
    let raf = 0;
    let inside = false;
    let px = -1e4, py = -1e4; // pointer
    let lx = 0, ly = 0, travel = 0; // last emission point
    // reticle box (centre + half extents) chasing a target box
    const box = { x: -1e4, y: -1e4, w: RET, h: RET };
    const vel = { x: 0, y: 0, w: 0, h: 0 };
    let target: Element | null = null;

    const measure = () => (attract = [...document.querySelectorAll('[data-ripple-attract]')].map((el) => el.getBoundingClientRect()));
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = innerWidth * dpr;
      cv.height = innerHeight * dpr;
      measure();
    };
    const hotAt = (x: number, y: number) => attract.some((r) => x > r.left - 40 && x < r.right + 40 && y > r.top - 40 && y < r.bottom + 40);
    const emit = (x: number, y: number, amp: number) => {
      rings.push({ x, y, t: performance.now() / 1000, amp, hot: hotAt(x, y) });
      if (rings.length > MAX) rings.shift();
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    let last = performance.now() / 1000;
    const draw = () => {
      raf = 0;
      const now = performance.now() / 1000;
      const dt = Math.min(0.05, now - last);
      last = now;
      while (rings.length && now - rings[0].t > LIFE) rings.shift();

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);

      // wavefronts: thin rings, brightest at birth, fading as they spread
      for (const r of rings) {
        const age = (now - r.t) / LIFE;
        const rad = C * LIFE * age + 2;
        ctx.globalAlpha = r.amp * (1 - age) ** 1.6 * (r.hot ? 0.75 : 0.45);
        ctx.strokeStyle = r.hot ? amber : faint;
        ctx.lineWidth = r.hot ? 1.25 : 1;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      // reticle: critically-damped spring toward the pointer, or toward the hovered control's box
      let tx = px, ty = py, tw = RET, th = RET;
      if (target?.isConnected) {
        const b = target.getBoundingClientRect();
        tx = b.left + b.width / 2;
        ty = b.top + b.height / 2;
        tw = b.width / 2 + 5;
        th = b.height / 2 + 5;
      }
      const k = 520, c = 2 * Math.sqrt(k); // stiffness, critical damping
      for (const [key, goal] of [['x', tx], ['y', ty], ['w', tw], ['h', th]] as const) {
        vel[key] += (k * (goal - box[key]) - c * vel[key]) * dt;
        box[key] += vel[key] * dt;
      }
      const locked = !!target;
      if (inside) {
        const arm = locked ? Math.min(8, box.w * 0.5, box.h * 0.5) : 4;
        ctx.globalAlpha = locked ? 0.95 : 0.7;
        ctx.strokeStyle = locked ? amber : ink;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            const cx = box.x + sx * box.w, cy = box.y + sy * box.h;
            ctx.moveTo(cx - sx * arm, cy);
            ctx.lineTo(cx, cy);
            ctx.lineTo(cx, cy - sy * arm);
          }
        ctx.stroke();
        if (!locked) {
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = ink;
          ctx.fillRect(box.x - 0.75, box.y - 0.75, 1.5, 1.5);
        }
      }

      const moving = Math.abs(vel.x) + Math.abs(vel.y) + Math.abs(vel.w) + Math.abs(vel.h) > 0.5;
      if (!document.hidden && (rings.length || moving)) raf = requestAnimationFrame(draw);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (!inside) {
        inside = true;
        box.x = lx = px = e.clientX;
        box.y = ly = py = e.clientY;
      }
      px = e.clientX;
      py = e.clientY;
      const step = Math.hypot(px - lx, py - ly);
      travel += step;
      // faster sweeps make slightly stronger fronts; emit along the path so fast flicks still draw a clean cone
      const amp = Math.min(1, 0.45 + step / 60);
      while (travel >= SPACING) {
        travel -= SPACING;
        const f = step ? 1 - travel / step : 1;
        emit(lx + (px - lx) * f, ly + (py - ly) * f, amp);
      }
      lx = px;
      ly = py;
      const el = (e.target as Element | null)?.closest?.(INTERACTIVE) ?? null;
      target = el && !(el as HTMLButtonElement).disabled ? el : null;
      kick();
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      emit(e.clientX, e.clientY, 1);
      setTimeout(() => (emit(e.clientX, e.clientY, 0.7), kick()), 90);
      kick();
    };
    const onLeave = () => {
      inside = false;
      target = null;
      kick();
    };
    // scrolling moves the page under a still pointer: re-pick what it is over so the reticle doesn't lock onto a stale spot
    const onScroll = () => {
      measure();
      if (!inside) return;
      const el = document.elementFromPoint(px, py)?.closest(INTERACTIVE) ?? null;
      target = el && !(el as HTMLButtonElement).disabled ? el : null;
      kick();
    };
    resize();
    addEventListener('resize', resize);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('scroll', onScroll);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onDown);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, [theme]);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 h-full w-full" style={{ zIndex: 40 }} />;
}
