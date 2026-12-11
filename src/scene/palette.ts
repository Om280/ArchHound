import { useMemo } from 'react';
import { Color } from 'three';
import { cssVar, useTheme } from '../theme';

/** theme tokens resolved for WebGL (linear Colors); re-resolved whenever the theme flips */
export function usePalette() {
  const theme = useTheme();
  return useMemo(() => {
    const c = (n: string) => new Color(cssVar(n) || '#808080');
    return {
      light: theme === 'light',
      bg: cssVar('--scene-bg'),
      amber: c('--amber-400'),
      teal: c('--teal-400'),
      red: c('--red-400'),
      ok: c('--ok-400'),
      ink100: c('--ink-100'),
      ink300: c('--ink-300'),
      ink500: c('--ink-500'),
      ink700: c('--ink-700'),
      ink800: c('--ink-800'),
    };
  }, [theme]);
}
export type Palette = ReturnType<typeof usePalette>;
