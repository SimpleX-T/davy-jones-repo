import { lazy, Suspense, type ReactNode } from 'react';
import { CinemaChrome } from '@/components/hud/CinemaChrome';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { useJourney } from '@/state/journey';
import { useUrlSync } from '@/state/router';

// Acts load lazily so the harbour does not pay for the lab, Monaco or Sandpack.
const Harbor = lazy(() => import('@/acts/harbor/Harbor'));
const Voyage = lazy(() => import('@/acts/voyage/Voyage'));
const Rest = lazy(() => import('@/acts/rest/Rest'));
const Lab = lazy(() => import('@/acts/lab/Lab'));
const Awakening = lazy(() => import('@/acts/awakening/Awakening'));
const Reveal = lazy(() => import('@/acts/reveal/Reveal'));

export function App() {
  useUrlSync();
  const current = useJourney((s) => s.current);
  const dispatch = useJourney((s) => s.dispatch);
  const sessionId = useJourney((s) => s.lab.sessionId);
  const creatureId = useJourney((s) => s.reveal.creatureId);

  let act: ReactNode = null;
  switch (current) {
    case 'harbor':
      act = <Harbor />;
      break;
    case 'voyage':
    case 'wreck':
      act = <Voyage />;
      break;
    case 'rest':
      act = <Rest />;
      break;
    case 'lab':
      act = <Lab key={sessionId} />;
      break;
    case 'awakening':
      act = <Awakening key={creatureId} />;
      break;
    case 'reveal':
      act = <Reveal key={creatureId} />;
      break;
  }

  return (
    <>
      <ErrorBoundary
        resetKey={`${current}:${sessionId ?? ''}:${creatureId ?? ''}`}
        onReset={() => dispatch({ type: 'HARBOR' })}
      >
        <Suspense fallback={<LoadingScreen progress={0} label="Raising the curtain…" />}>
          {act}
        </Suspense>
      </ErrorBoundary>
      <CinemaChrome />
    </>
  );
}
