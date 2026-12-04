// Destruction confirmation (lab Req 9.1, 9.7): permanent-action warning and a case-sensitive typed
// owner/repo. "Confirm and burn" stays disabled (and so keyboard-inert) until the text matches
// exactly. A native modal <dialog> (plus trapTab) traps focus. The server re-checks the typed value.
import { useEffect, useRef, useState } from 'react';
import { trapTab } from '@/lib/focus-trap';

export interface BurnConfirmModalProps {
  repoId: string;
  busy: boolean;
  error: string | null;
  /** Set when GitHub needs the delete_repo scope first. */
  upgradeUrl: string | null;
  onConfirm: (typed: string) => void;
  onBack: () => void;
}

export function BurnConfirmModal({
  repoId,
  busy,
  error,
  upgradeUrl,
  onConfirm,
  onBack,
}: BurnConfirmModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');
  const matches = typed === repoId;
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onKeyDown={trapTab}
      className="modal modal--rest modal--burn"
      aria-labelledby="burn-title"
      aria-describedby="burn-warning"
      data-testid="burn-modal"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onBack();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (matches && !busy) onConfirm(typed);
        }}
      >
        <h2 id="burn-title">Burn the ship</h2>
        <p id="burn-warning" className="modal__warning">
          This permanently deletes <code>{repoId}</code> from GitHub: its code, issues, pull
          requests and stars. It cannot be undone.
        </p>
        <label>
          Type <code>{repoId}</code> to confirm
          <input
            className="field"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            aria-invalid={typed.length > 0 && !matches}
            data-testid="burn-input"
          />
        </label>
        {error && (
          <p className="modal__error" role="alert">
            {error}
            {upgradeUrl && (
              <>
                {' '}
                <a href={upgradeUrl}>Grant delete permission on GitHub</a>
              </>
            )}
          </p>
        )}
        <div className="modal__row">
          <button type="button" className="btn btn--ghost" onClick={onBack} disabled={busy}>
            Back
          </button>
          <button
            type="submit"
            className="btn btn--danger"
            disabled={!matches || busy}
            data-testid="burn-confirm"
          >
            {busy ? 'Lighting the pyre…' : 'Confirm and burn'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
