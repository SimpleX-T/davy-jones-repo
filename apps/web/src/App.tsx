import { lazy, Suspense } from 'react';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { useJourney } from '@/state/journey';
import { useUrlSync } from '@/state/router';

// Acts load lazily so the harbour does not pay for the lab, Monaco or Sandpack.
const Harbor = lazy(() => import('@/acts/harbor/Harbor'));
const Voyage = lazy(() => import('@/acts/voyage/Voyage'));
const RestScreen = lazy(() => import('@/acts/voyage/RestScreen'));
const Lab = lazy(() => import('@/acts/lab/Lab'));
const Awakening = lazy(() => import('@/acts/awakening/Awakening'));

export function App() {
  useUrlSync();
  const current = useJourney((s) => s.current);
  const sessionId = useJourney((s) => s.lab.sessionId);
  const creatureId = useJourney((s) => s.reveal.creatureId);

  let act;
  switch (current) {
    case 'harbor':
      act = <Harbor />;
      break;
    case 'voyage':
    case 'wreck':
      act = <Voyage />;
      break;
    case 'rest':
      act = <RestScreen />;
      break;
    case 'lab':
      act = <Lab key={sessionId} />;
      break;
    case 'awakening':
      act = <Awakening key={creatureId} />;
      break;
    default:
      act = (
        <div className="act act--pending" role="status">
          This act is still being built.
        </div>
      );
  }

  return (
    <Suspense fallback={<LoadingScreen progress={0} label="Raising the curtain…" />}>
      {act}
    </Suspense>
  );
}
