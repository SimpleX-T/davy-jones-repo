// The put-to-rest ceremony (burial / burning / wreath) has its own spec and is NOT built in this
// pass. This screen is a visible stand-in so the journey's rest branch still resolves; it is
// logged and recorded in the Implementation notes rather than stubbed silently.
import { useEffect } from 'react';
import { ChoicePrompt } from '@/components/hud/ChoicePrompt';
import { currentWreck, useJourney } from '@/state/journey';

export default function RestScreen() {
  const journey = useJourney();
  const w = currentWreck(journey);
  useEffect(
    () => console.warn('[NOT BUILT] put-to-rest ceremony: showing the stand-in rest screen'),
    [],
  );
  return (
    <div className="act act--rest" data-testid="rest">
      <div className="rest-card">
        <h2>Put to rest</h2>
        <p>
          {w ? `${w.owner}/${w.repo}` : 'The wreck'} will sleep. The burial, burning and wreath
          ceremonies are not built yet in this version.
        </p>
      </div>
      <ChoicePrompt
        title="Lay it down?"
        choices={[
          {
            id: 'rest',
            label: w?.owned ? 'Bury it' : 'Lay a wreath',
            onSelect: () => journey.dispatch({ type: 'REST_COMPLETE' }),
          },
          {
            id: 'back',
            label: 'Not yet',
            onSelect: () => journey.dispatch({ type: 'REST_CANCEL' }),
          },
        ]}
      />
    </div>
  );
}
