import { navigate, useRoute } from '../router';
import { useApp } from '../store';

const LINKS = [
  { path: '/', label: 'Overview' },
  { path: '/sim', label: 'Simulator' },
  { path: '/lab', label: 'Lab' },
  { path: '/results', label: 'Results' },
];

export function Nav() {
  const { path } = useRoute();
  const { presetId, seed } = useApp();
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 flex items-center justify-between gap-2 px-3 py-3 sm:px-6">
      <button
        onClick={() => navigate('/')}
        className="pointer-events-auto flex shrink-0 items-center gap-2 rounded-full border border-ink-700/60 bg-ink-950/70 px-2.5 py-1.5 backdrop-blur-md"
        aria-label="ArchHound home"
      >
        <img src="./favicon.svg" alt="" className="h-4 w-4" />
        <span className="hidden text-sm font-medium tracking-tight sm:inline">ArchHound</span>
      </button>
      <nav className="pointer-events-auto flex gap-1 rounded-full border border-ink-700/60 bg-ink-950/70 p-1 backdrop-blur-md">
        {LINKS.map((l) => {
          const active = l.path === '/' ? path === '/' : path.startsWith(l.path);
          return (
            <button
              key={l.path}
              onClick={() => navigate(l.path, l.path === '/' ? undefined : { preset: presetId, seed })}
              className={`rounded-full px-2.5 py-1 text-xs sm:px-3 transition-colors duration-200 sm:text-sm ${
                active ? 'bg-ink-100 text-ink-950' : 'text-ink-300 hover:text-ink-100'
              }`}
            >
              {l.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
