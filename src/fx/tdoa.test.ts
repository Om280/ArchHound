import { expect, test } from 'vitest';
import { localize } from './tdoa';

test('TDOA fit recovers the source from noiseless arrivals', () => {
  const src = { x: 412, y: 233 };
  const sensors = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const x = src.x + Math.cos(a) * (100 + i * 15);
    const y = src.y + Math.sin(a) * (100 + i * 15);
    return { x, y, tau: 50 + Math.hypot(x - src.x, y - src.y) };
  });
  const end = localize(sensors).at(-1)!;
  expect(Math.hypot(end.x - src.x, end.y - src.y)).toBeLessThan(0.5);
});
