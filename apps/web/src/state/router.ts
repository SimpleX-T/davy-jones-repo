// Keeps the URL and the Journey_Store in step (voyage Req 12.6–12.7, lab Req 17): a deep link
// restores its state without replaying from the harbour; state changes push history entries;
// back/forward restore the linked state.
import { useEffect } from 'react';
import { withIso } from '@/lib/isolation';
import { parseRoute, routeToEvent, urlForState, useJourney } from './journey';

export function useUrlSync(): void {
  useEffect(() => {
    const restore = () => {
      const ev = routeToEvent(parseRoute(window.location.pathname));
      if (ev) useJourney.getState().dispatch(ev);
      else if (parseRoute(window.location.pathname).kind === 'harbor')
        useJourney.getState().dispatch({ type: 'HARBOR' });
    };
    const initial = routeToEvent(parseRoute(window.location.pathname));
    if (initial) useJourney.getState().dispatch(initial);

    const unsub = useJourney.subscribe((s) => {
      // An isolated (/iso) document stays isolated across in-app navigation.
      const url = withIso(urlForState(s), window.location.pathname);
      if (url !== window.location.pathname)
        window.history.pushState(null, '', url + window.location.search);
    });
    window.addEventListener('popstate', restore);
    return () => {
      unsub();
      window.removeEventListener('popstate', restore);
    };
  }, []);
}
