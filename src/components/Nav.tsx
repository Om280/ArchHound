import { Moon, Sun } from 'lucide-react';
import { navigate, useRoute } from '../router';
import { useApp } from '../store';
import { setTheme, useTheme } from '../theme';

const LINKS = [
  { path: '/', label: 'Overview' },
  { path: '/sim', label: 'Simulator' },
  { path: '/lab', label: 'Lab' },
  { path: '/results', label: 'Results' },
  { path: '/about', label: 'About' },
];

const pill = 'pointer-events-auto rounded-full border border-ink-700 bg-ink-900/80 shadow-card backdrop-blur-md';

export function Nav() {
  const { path } = useRoute();
  const { presetId, seed } = useApp();
  const theme = useTheme();
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 flex h-14 items-center justify-between gap-2 px-3 sm:px-6">
      <button onClick={() => navigate('/')} className={`${pill} flex h-9 shrink-0 items-center gap-2 px-3`} aria-label="ArchHound home">
        <img src="./favicon.svg" alt="" className="h-4 w-4" />
        <span className="hidden text-sm font-medium tracking-tight sm:inline">ArchHound</span>
      </button>
      <div className="flex items-center gap-2">
        <nav className={`${pill} flex h-9 items-center gap-0.5 p-1`} aria-label="Primary">
          {LINKS.map((l) => {
            const active = l.path === '/' ? path === '/' : path.startsWith(l.path);
            return (
              <button
                key={l.path}
                onClick={() => navigate(l.path, l.path === '/' || l.path === '/about' ? undefined : { preset: presetId, seed })}
                aria-current={active ? 'page' : undefined}
                className={`h-7 rounded-full px-2.5 text-xs font-medium transition-colors duration-200 sm:px-3.5 sm:text-sm ${l.path === '/' ? 'hidden sm:block' : ''} ${
                  active ? 'bg-ink-100 text-ink-950' : 'text-ink-300 hover:text-ink-100'
                }`}
              >
                {l.label}
              </button>
            );
          })}
        </nav>
        <button
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          className={`${pill} grid h-9 w-9 shrink-0 place-items-center text-ink-300 transition-colors hover:text-ink-100`}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={theme === 'light' ? 'Dark mode' : 'Light mode'}
        >
          {theme === 'light' ? <Moon size={16} strokeWidth={1.75} /> : <Sun size={16} strokeWidth={1.75} />}
        </button>
      </div>
    </header>
  );
}
