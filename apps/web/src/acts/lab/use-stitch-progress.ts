// Streams POST /api/stitch into the suture state machine. On a dropped connection it shows
// "reconnecting", waits 2 s and resumes with Last-Event-ID; already-reached states are kept
// (the reducer is idempotent), so replayed events are harmless (lab Req 7.8).
import { useEffect, useReducer, useState } from 'react';
import type { StitchEvent, StitchRequest } from '@djr/shared';
import { api } from '@/lib/api';
import { INITIAL_STITCH, stitchReducer, type StitchProgress } from './stitch-progress';

export type StitchConnection = 'idle' | 'open' | 'reconnecting' | 'closed';

const RECONNECT_MS = 2000;
const MAX_RECONNECTS = 5;

type Action = { event: StitchEvent; id: string | null } | { reset: true };

function reducer(s: StitchProgress, a: Action): StitchProgress {
  return 'reset' in a ? INITIAL_STITCH : stitchReducer(s, a.event, a.id);
}

export function useStitchProgress(request: StitchRequest | null): {
  progress: StitchProgress;
  connection: StitchConnection;
} {
  const [progress, dispatch] = useReducer(reducer, INITIAL_STITCH);
  const [connection, setConnection] = useState<StitchConnection>('idle');

  useEffect(() => {
    if (!request) return;
    const abort = new AbortController();
    let lastId: string | undefined;
    let done = false;

    const run = async () => {
      await Promise.resolve();
      dispatch({ reset: true });
      for (let attempt = 0; attempt <= MAX_RECONNECTS && !abort.signal.aborted; attempt++) {
        try {
          setConnection('open');
          for await (const { event, id } of api.stitch(request, abort.signal, lastId)) {
            if (id) lastId = id;
            dispatch({ event, id });
            if (event.type === 'stitch_complete' || event.type === 'stitch_failed') done = true;
          }
          if (done || abort.signal.aborted) break;
          throw new Error('stream ended before stitch_complete');
        } catch (err) {
          if (abort.signal.aborted) return;
          console.warn('[stitch] connection lost, reconnecting', err);
          setConnection('reconnecting');
          await new Promise((r) => setTimeout(r, RECONNECT_MS));
        }
      }
      if (!abort.signal.aborted) {
        setConnection('closed');
        if (!done)
          dispatch({
            event: { type: 'stitch_failed', reason: 'The line to the lab went dead.' },
            id: null,
          });
      }
    };
    void run();
    return () => abort.abort();
  }, [request]);

  return { progress, connection };
}
