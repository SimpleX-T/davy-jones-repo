// Live preview for `webcontainers` creatures (lab task 25): the creature's Node server runs in a
// WebContainer and its URL is shown in an iframe. Needs a cross-origin isolated page, so this
// reloads the route under /iso first. Errors after the server is up show as an overlay.
import { useEffect, useRef, useState } from 'react';
import type { CreatureData } from '@djr/shared';
import { requireIsolation } from '@/lib/isolation';
import { runCreature } from '@/lib/webcontainer';

const ERROR_LINE = /\b(\w*Error|Exception)\b[:\s]|Uncaught|npm ERR!/;

export interface WebContainerPreviewProps {
  creature: CreatureData;
  onRendered: () => void;
  onUnavailable: (reason: string) => void;
}

export function WebContainerPreview({
  creature,
  onRendered,
  onUnavailable,
}: WebContainerPreviewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const cbs = useRef({ onRendered, onUnavailable });
  useEffect(() => {
    cbs.current = { onRendered, onUnavailable };
  }, [onRendered, onUnavailable]);

  useEffect(() => {
    const state = requireIsolation();
    if (state === 'reloading') {
      queueMicrotask(() => setReloading(true));
      return;
    }
    if (state === 'unavailable') {
      cbs.current.onUnavailable(
        'This browser cannot isolate the page, which the creature’s Node runtime needs.',
      );
      return;
    }
    let disposed = false;
    let up = false;
    let stop: (() => Promise<void>) | null = null;
    const files = Object.fromEntries(creature.sourceFiles.map((f) => [f.path, f.content]));
    runCreature(files, {
      onLine: (line) => {
        if (disposed) return;
        setLines((l) => [...l.slice(-60), line]);
        if (up && ERROR_LINE.test(line)) setError(line);
      },
      onServerReady: (u) => {
        if (disposed) return;
        up = true;
        setUrl(u);
        cbs.current.onRendered();
      },
      onExit: (code, phase) => {
        if (disposed || phase !== 'run') return;
        if (up) setError(`The creature's process stopped (exit ${code}).`);
      },
    })
      .then((run) => {
        stop = run.stop;
        if (disposed) void run.stop();
        run.ready.catch((err: unknown) => {
          if (!disposed && !up)
            cbs.current.onUnavailable(
              `The creature did not start: ${err instanceof Error ? err.message : String(err)}`,
            );
        });
      })
      .catch((err: unknown) => {
        console.error('[reveal] WebContainer failed to boot', err);
        if (!disposed)
          cbs.current.onUnavailable('The WebContainer could not boot in this browser.');
      });
    return () => {
      disposed = true;
      void stop?.();
    };
  }, [creature]);

  if (reloading)
    return (
      <p className="preview__waking" role="status">
        Opening an isolated berth for the creature…
      </p>
    );

  return (
    <div
      className="preview"
      data-testid="preview"
      data-runtime="webcontainers"
      data-rendered={!!url}
    >
      {url ? (
        <iframe className="preview__frame" src={url} title="Live creature preview" />
      ) : (
        <pre className="preview__log" aria-live="polite">
          {lines.join('\n') || 'Booting the WebContainer…'}
        </pre>
      )}
      {error && (
        <div className="preview__error" role="alert">
          <strong>{error}</strong>
          <button type="button" className="btn btn--ghost" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
