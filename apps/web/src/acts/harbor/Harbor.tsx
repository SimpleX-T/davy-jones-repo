// Act I is not specced yet (milestone 6). This is the placeholder harbour scene plus the minimum
// needed to start a voyage: a "set sail" button for the showcase wrecks and a repo field.
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useFx } from '@/scenes/stage/fx';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { useJourney } from '@/state/journey';
import { HarborPlaceholder } from './HarborPlaceholder';

export function parseRepoInput(input: string): { owner: string; repo: string } | null {
  const m = input
    .trim()
    .match(/^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? { owner: m[1]!, repo: m[2]! } : null;
}

export default function Harbor() {
  const dispatch = useJourney((s) => s.dispatch);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => useFx.getState().setGrade('harbor'), []);

  const sail = async () => {
    setBusy(true);
    setError(null);
    try {
      const typed = parseRepoInput(input);
      if (input.trim() && !typed) {
        setError('That is no chart I can read. Try owner/repo.');
        return;
      }
      const wrecks = typed ? [typed] : await api.showcase();
      dispatch({
        type: 'VOYAGE_START',
        wrecks: wrecks.map((w) => ({ ...w, autopsy: null, traits: null })),
      });
    } catch (err) {
      console.error('[harbor] showcase failed', err);
      setError('The harbourmaster has lost the charts. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="act act--harbor" data-testid="harbor">
      <StageCanvas label="Act I: the harbour (placeholder)">
        <HarborPlaceholder />
      </StageCanvas>
      <form
        className="harbor-panel"
        onSubmit={(e) => {
          e.preventDefault();
          void sail();
        }}
      >
        <h1>Davy Jones&apos; Repo</h1>
        <p>Every dead repository is a ship at the bottom of the sea.</p>
        <label className="sr-only" htmlFor="repo">
          A dead repository (owner/repo)
        </label>
        <input
          id="repo"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="owner/repo — or leave empty for the showcase wrecks"
        />
        <button type="submit" className="btn btn--life" disabled={busy}>
          {busy ? 'Casting off…' : 'Set sail'}
        </button>
        {error && (
          <p className="harbor-panel__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
