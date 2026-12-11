import { lazy, Suspense, useEffect } from 'react';
import { useRoute } from './router';
import { Nav } from './components/Nav';

const Landing = lazy(() => import('./pages/Landing'));
const Simulator = lazy(() => import('./pages/Simulator'));
const Lab = lazy(() => import('./pages/Lab'));
const Results = lazy(() => import('./pages/Results'));
const About = lazy(() => import('./pages/About'));

export default function App() {
  const { path } = useRoute();
  // a new page starts at the top; query-only changes (seed, preset) keep the scroll position
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);
  const Page = path.startsWith('/sim') ? Simulator : path.startsWith('/lab') ? Lab : path.startsWith('/results') ? Results : path.startsWith('/about') ? About : Landing;
  return (
    <>
      <Nav />
      <Suspense fallback={<div className="grid h-dvh place-items-center font-mono text-xs text-ink-500">loading…</div>}>
        <Page />
      </Suspense>
    </>
  );
}
