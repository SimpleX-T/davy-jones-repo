// Live preview (lab Req 13): Sandpack for `sandpack` creatures, WebContainers for `webcontainers`
// ones. Sandpack's bundler runs in an iframe we create ourselves so it can be `credentialless`,
// which keeps it working on an isolated (/iso) page too, where a plain iframe would be blocked. "Waking the creature…" shows until the first render; runtime
// errors after that show as an overlay in the pane; with no render in 60 s the creature concept
// stands in for the preview.
import { useEffect, useRef, useState } from 'react';
import { loadSandpackClient, type SandpackClient } from '@codesandbox/sandpack-client';
import type { CreatureData } from '@djr/shared';
import { credentiallessFrame, withTemplate } from '@/acts/awakening/SandpackRunner';
import { WebContainerPreview } from './WebContainerPreview';

export const PREVIEW_TIMEOUT_MS = 60_000;

type Msg = Record<string, unknown> & { type?: string };

function Unavailable({ creature, reason }: { creature: CreatureData; reason: string }) {
  return (
    <div className="preview-unavailable" data-testid="preview-unavailable">
      <h3>Preview unavailable</h3>
      <p className="preview-unavailable__why">{reason}</p>
      <p>{creature.fusionPlan.creatureConcept}</p>
    </div>
  );
}

function SandpackPane({ creature }: { creature: CreatureData }) {
  const host = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<{ message: string; stack?: string } | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const frame = credentiallessFrame();
    frame.title = 'Live creature preview';
    frame.className = 'preview__frame';
    el.appendChild(frame);
    let client: SandpackClient | null = null;
    let disposed = false;
    let seenRender = false;
    const files = Object.fromEntries(creature.sourceFiles.map((f) => [f.path, f.content]));
    const timer = setTimeout(() => !seenRender && setTimedOut(true), PREVIEW_TIMEOUT_MS);

    loadSandpackClient(
      frame,
      { files: withTemplate(files), template: 'create-react-app' },
      {
        showOpenInCodeSandbox: false,
        showErrorScreen: false,
        showLoadingScreen: false,
      },
    )
      .then((c) => {
        if (disposed) return c.destroy();
        client = c as unknown as SandpackClient;
        client.listen((raw) => {
          const m = raw as unknown as Msg;
          if (m.type === 'done' && !m.compilatonError) {
            seenRender = true;
            setRendered(true);
            clearTimeout(timer);
          } else if (m.type === 'action' && m.action === 'show-error') {
            const payload = m as {
              title?: string;
              message?: string;
              payload?: { frames?: { fileName?: string; lineNumber?: number }[] };
            };
            const stack = payload.payload?.frames
              ?.map((f) => `  at ${f.fileName ?? '?'}:${f.lineNumber ?? '?'}`)
              .join('\n');
            setError({ message: `${payload.title ?? 'Error'}: ${payload.message ?? ''}`, stack });
          } else if (m.type === 'start') {
            setError(null);
          }
        });
      })
      .catch((err: unknown) => {
        console.error('[reveal] Sandpack failed to start', err);
        setTimedOut(true);
      });

    return () => {
      disposed = true;
      clearTimeout(timer);
      client?.destroy();
      frame.remove();
    };
  }, [creature]);

  if (timedOut && !rendered)
    return <Unavailable creature={creature} reason="The creature did not wake within a minute." />;

  return (
    <div className="preview" data-testid="preview" data-rendered={rendered}>
      <div ref={host} className="preview__host" />
      {!rendered && (
        <p className="preview__waking" role="status">
          Waking the creature…
        </p>
      )}
      {rendered && error && (
        <div className="preview__error" role="alert">
          <strong>{error.message}</strong>
          {error.stack && <pre>{error.stack}</pre>}
          <button type="button" className="btn btn--ghost" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

export function SandboxPreview({ creature }: { creature: CreatureData }) {
  if (creature.runtime === 'webcontainers') return <WebContainerPane creature={creature} />;
  return <SandpackPane creature={creature} />;
}

/** Same waking indicator and 60 s fallback as the Sandpack pane. */
function WebContainerPane({ creature }: { creature: CreatureData }) {
  const [rendered, setRendered] = useState(false);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  useEffect(() => {
    if (rendered) return;
    const t = setTimeout(
      () => setUnavailable((u) => u ?? 'The creature did not wake within a minute.'),
      PREVIEW_TIMEOUT_MS * 2,
    );
    return () => clearTimeout(t);
  }, [rendered]);
  if (unavailable && !rendered) return <Unavailable creature={creature} reason={unavailable} />;
  return (
    <WebContainerPreview
      creature={creature}
      onRendered={() => setRendered(true)}
      onUnavailable={(reason) => setUnavailable(reason)}
    />
  );
}
