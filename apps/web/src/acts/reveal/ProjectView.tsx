// Project_View (lab Req 12–16): file tree + read-only Monaco with provenance, live Sandpack
// preview, the Stitch_Report, Download ZIP and Push to GitHub.
import { useEffect, useState } from 'react';
import type { CreatureData } from '@djr/shared';
import { api, type PushRequest } from '@/lib/api';
import { FileTree } from './FileTree';
import { MonacoViewer } from './MonacoViewer';
import { entryPoint } from './provenance';
import { PushModal } from './PushModal';
import { SandboxPreview } from './SandboxPreview';
import { StitchReport } from './StitchReport';

type Tab = 'editor' | 'preview' | 'report';

export function ProjectView({
  creature: given,
  creatureId,
}: {
  creature?: CreatureData | null;
  creatureId: string;
}) {
  const [creature, setCreature] = useState<CreatureData | null>(given ?? null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() =>
    given ? entryPoint(given.sourceFiles) : null,
  );
  const [tab, setTab] = useState<Tab>('editor');
  const [zipState, setZipState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [pushOpen, setPushOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (given) return;
    let cancelled = false;
    api
      .creature(creatureId)
      .then((c) => {
        if (cancelled) return;
        setCreature(c);
        setSelected(entryPoint(c.sourceFiles));
      })
      .catch((err: unknown) => {
        console.error('[reveal] creature failed to load', err);
        if (!cancelled) setError('This creature has wandered off. Its record could not be found.');
      });
    return () => {
      cancelled = true;
    };
  }, [given, creatureId]);

  const download = async () => {
    setZipState('busy');
    try {
      const blob = await api.creatureZip(creatureId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${creatureId}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setZipState('idle');
    } catch (err) {
      console.error('[reveal] ZIP export failed', err);
      setZipState('error');
    }
  };

  const push = async (req: PushRequest) => {
    const r = await api.push(creatureId, req);
    setRepoUrl(r.repoUrl);
    setPushOpen(false);
  };

  if (error)
    return (
      <div className="project project--error" role="alert">
        {error}
      </div>
    );
  if (!creature)
    return (
      <div className="project project--loading" role="status">
        Unrolling the blueprints…
      </div>
    );

  const file = creature.sourceFiles.find((f) => f.path === selected) ?? creature.sourceFiles[0];

  return (
    <div className="project" data-testid="project-view" data-tab={tab}>
      <header className="project__bar">
        <h1 className="project__title">
          {(() => {
            const full = creature.fusionPlan.creatureConcept.trim();
            const colon = full.indexOf(':');
            if (colon > 0 && colon < 72) return full.slice(0, colon).trim();
            return full.length > 64 ? `${full.slice(0, 61).trimEnd()}…` : full;
          })()}
        </h1>
        <nav className="project__tabs" role="tablist" aria-label="Project panes">
          {(['editor', 'preview', 'report'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className="tab"
              onClick={() => setTab(t)}
              data-tab={t}
            >
              {t === 'editor' ? 'Editor' : t === 'preview' ? 'Preview' : 'Stitch Report'}
            </button>
          ))}
        </nav>
        <div className="project__actions">
          <button
            type="button"
            className="btn"
            onClick={() => void download()}
            disabled={zipState === 'busy'}
            data-testid="zip"
          >
            {zipState === 'busy'
              ? 'Packing…'
              : zipState === 'error'
                ? 'ZIP failed — retry'
                : 'Download ZIP'}
          </button>
          {repoUrl ? (
            <a
              className="btn btn--life"
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              data-testid="view-on-github"
            >
              View on GitHub
            </a>
          ) : (
            <button
              type="button"
              className="btn btn--life"
              onClick={() => setPushOpen(true)}
              data-testid="push"
            >
              Push to GitHub
            </button>
          )}
        </div>
      </header>
      <div className="project__body">
        <aside className="project__tree">
          <FileTree
            files={creature.sourceFiles}
            selected={file?.path ?? null}
            onSelect={(p) => {
              setSelected(p);
              if (tab === 'report') setTab('editor');
            }}
          />
        </aside>
        <section className="project__editor" aria-label="Source">
          {file && <MonacoViewer file={file} />}
        </section>
        <section
          className="project__side"
          aria-label={tab === 'report' ? 'Stitch report' : 'Live preview'}
        >
          <div hidden={tab === 'report'} className="project__preview">
            <SandboxPreview creature={creature} />
          </div>
          {tab === 'report' && <StitchReport creature={creature} />}
        </section>
      </div>
      {pushOpen && (
        <PushModal
          concept={creature.fusionPlan.creatureConcept}
          onConfirm={push}
          onClose={() => setPushOpen(false)}
        />
      )}
    </div>
  );
}
