// Burial confirmation (lab Req 8.2): Bury (default, reversible), Burn the ship (permanent), Cancel.
import { useEffect, useRef } from 'react';
import { trapTab } from '@/lib/focus-trap';

export interface BurialConfirmModalProps {
  repoId: string;
  busy: boolean;
  error: string | null;
  onBury: () => void;
  onBurn: () => void;
  onCancel: () => void;
}

export function BurialConfirmModal({
  repoId,
  busy,
  error,
  onBury,
  onBurn,
  onCancel,
}: BurialConfirmModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const bury = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    bury.current?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      onKeyDown={trapTab}
      className="modal modal--rest"
      aria-labelledby="burial-title"
      data-testid="burial-modal"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="burial-title">Put {repoId} to rest</h2>
      <p>
        <strong>Bury</strong> commits a <code>TOMBSTONE.md</code> with its postmortem and archives
        the repository. It can be undone.
      </p>
      <p>
        <strong>Burn the ship</strong> deletes the repository from GitHub. It cannot be undone.
      </p>
      {error && (
        <p className="modal__error" role="alert">
          {error}
        </p>
      )}
      <div className="modal__row">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn--danger"
          onClick={onBurn}
          disabled={busy}
          data-testid="burn"
        >
          Burn the ship
        </button>
        <button
          ref={bury}
          type="button"
          className="btn btn--life"
          onClick={onBury}
          disabled={busy}
          data-testid="bury"
        >
          {busy ? 'Digging…' : error ? 'Try the burial again' : 'Bury'}
        </button>
      </div>
    </dialog>
  );
}
