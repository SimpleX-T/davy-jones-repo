// Read-only Monaco with provenance (lab Req 12): a labelled bar above each provenance region
// (organ · donor · file · license), a left border along it, and the full header on hover or on
// click/keyboard focus of the label. Falls back to a <pre> with the same annotations if Monaco
// cannot load (Req 12.7).
import { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import type { GeneratedFile } from '@djr/shared';
import { ORGAN_COLOURS } from '@/scenes/characters/organs';
import { languageFor, regionHeader, regionLabel } from './provenance';

type Monaco = Parameters<OnMount>[1];
type CodeEditor = Parameters<OnMount>[0];

const LOAD_TIMEOUT_MS = 15_000;

export function MonacoViewer({ file }: { file: GeneratedFile }) {
  const [failed, setFailed] = useState(false);
  const [mounted, setMounted] = useState<{ editor: CodeEditor; monaco: Monaco } | null>(null);
  const [openRegion, setOpenRegion] = useState<number | null>(null);

  useEffect(() => {
    let done = false;
    const t = setTimeout(() => !done && setFailed(true), LOAD_TIMEOUT_MS);
    loader
      .init()
      .then(() => {
        done = true;
        clearTimeout(t);
      })
      .catch((err: unknown) => {
        console.error('[reveal] Monaco failed to load; using the <pre> fallback', err);
        done = true;
        clearTimeout(t);
        setFailed(true);
      });
    return () => clearTimeout(t);
  }, []);

  // Decorations and labelled view zones for the current file.
  const zoneIds = useRef<string[]>([]);
  useEffect(() => {
    if (!mounted) return;
    const { editor, monaco } = mounted;
    const regions = file.provenanceRegions;
    const decorations = editor.createDecorationsCollection(
      regions.map((r) => ({
        range: new monaco.Range(r.startLine, 1, r.endLine, 1),
        options: {
          isWholeLine: true,
          className: 'provenance-region',
          linesDecorationsClassName: 'provenance-bar',
          hoverMessage: { value: '```text\n' + regionHeader(r) + '\n```' },
        },
      })),
    );
    editor.changeViewZones((acc) => {
      zoneIds.current.forEach((id) => acc.removeZone(id));
      zoneIds.current = regions.map((r, i) => {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'provenance-annotation';
        node.style.setProperty('--organ', ORGAN_COLOURS[r.organ]);
        node.textContent = `◆ ${regionLabel(r)}`;
        node.title = regionHeader(r);
        node.setAttribute('aria-label', `Provenance: ${regionHeader(r).replace(/\n/g, ', ')}`);
        node.onclick = () => setOpenRegion((o) => (o === i ? null : i));
        node.onfocus = () => setOpenRegion(i);
        return acc.addZone({
          afterLineNumber: Math.max(0, r.startLine - 1),
          heightInPx: 22,
          domNode: node,
          suppressMouseDown: false,
        });
      });
    });
    return () => {
      decorations.clear();
      editor.changeViewZones((acc) => zoneIds.current.forEach((id) => acc.removeZone(id)));
      zoneIds.current = [];
    };
  }, [mounted, file]);

  const open = openRegion !== null ? file.provenanceRegions[openRegion] : undefined;

  if (failed) return <PreFallback file={file} />;

  return (
    <div className="monaco-wrap" data-testid="monaco">
      <Editor
        path={file.path}
        value={file.content}
        language={languageFor(file.path)}
        theme="vs-dark"
        options={{
          readOnly: true,
          domReadOnly: true,
          minimap: { enabled: false },
          fontSize: 13,
          scrollBeyondLastLine: false,
          renderLineHighlight: 'none',
          wordWrap: 'on',
          automaticLayout: true,
        }}
        loading={<p className="pane-loading">Opening the ledger…</p>}
        onMount={(editor, monaco) => setMounted({ editor, monaco })}
      />
      {open && (
        <pre className="provenance-tip" role="tooltip" onClick={() => setOpenRegion(null)}>
          {regionHeader(open)}
        </pre>
      )}
    </div>
  );
}

/** Req 12.7: plain <pre> with the same annotations as inline spans. */
export function PreFallback({ file }: { file: GeneratedFile }) {
  const lines = file.content.split('\n');
  return (
    <pre className="code-fallback" data-testid="code-fallback" tabIndex={0}>
      {lines.map((line, i) => {
        const n = i + 1;
        const starts = file.provenanceRegions.filter((r) => r.startLine === n);
        const inRegion = file.provenanceRegions.some((r) => n >= r.startLine && n <= r.endLine);
        return (
          <span key={i} className={inRegion ? 'code-line code-line--prov' : 'code-line'}>
            {starts.map((r, j) => (
              <span
                key={j}
                className="provenance-annotation provenance-annotation--inline"
                title={regionHeader(r)}
                tabIndex={0}
                style={{ ['--organ' as string]: ORGAN_COLOURS[r.organ] }}
              >
                ◆ {regionLabel(r)}
                {'\n'}
              </span>
            ))}
            {line}
            {'\n'}
          </span>
        );
      })}
    </pre>
  );
}
