import { lazy, Suspense } from 'react';
import { useRoute } from './router';
import { Nav } from './components/Nav';

const Landing = lazy(() => import('./pages/Landing'));
const Simulator = lazy(() => import('./pages/Simulator'));
const Lab = lazy(() => import('./pages/Lab'));
const Results = lazy(() => import('./pages/Results'));

export default function App() {
  const { path } = useRoute();
  const Page = path.startsWith('/sim') ? Simulator : path.startsWith('/lab') ? Lab : path.startsWith('/results') ? Results : Landing;
  return (
    <>
      <Nav />
      <Suspense fallback={<div className="grid h-dvh place-items-center font-mono text-xs text-ink-500">loading…</div>}>
        <Page />
      </Suspense>
    </>
  );
}
