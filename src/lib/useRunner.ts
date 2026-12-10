import { useCallback, useState } from 'react';

/** tracks progress (0..1) and errors of an async batch job */
export function useRunner() {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(fn: (onP: (f: number) => void) => Promise<T>): Promise<T | undefined> => {
    setError(null);
    setProgress(0);
    try {
      return await fn(setProgress);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }, []);
  return { run, progress, running: progress !== null, error };
}
