// Pre-push confirmation (lab Req 16.2, 16.5–16.6): proposed slug, description, public/private.
// Errors stay inside the modal so the user can retry.
import { useEffect, useRef, useState } from 'react';
import { ApiError, type PushRequest } from '@/lib/api';
import { slugify } from '@/lib/zip';

export interface PushModalProps {
  concept: string;
  onConfirm: (req: PushRequest) => Promise<void>;
  onClose: () => void;
}

export function PushModal({ concept, onConfirm, onClose }: PushModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [repoName, setRepoName] = useState(() => slugify(concept));
  const [description, setDescription] = useState(concept);
  const [isPrivate, setPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm({ repoName: slugify(repoName), description, isPrivate });
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Sign in with GitHub first; the harbour master needs to know whose fleet this joins.'
          : err instanceof Error
            ? err.message
            : 'The push failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="modal"
      onClose={onClose}
      aria-labelledby="push-title"
      data-testid="push-modal"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 id="push-title">Push to GitHub</h2>
        <label>
          Repository name
          <input
            className="field"
            value={repoName}
            onChange={(e) => setRepoName(e.target.value)}
            required
          />
        </label>
        <small className="modal__hint">
          Will be created as <code>{slugify(repoName)}</code> (a numeric suffix is added if it is
          taken).
        </small>
        <label>
          Description
          <textarea
            className="field"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="modal__check">
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setPrivate(e.target.checked)}
          />{' '}
          Private repository
        </label>
        {error && (
          <p className="modal__error" role="alert">
            {error}
          </p>
        )}
        <div className="modal__row">
          <button type="button" className="btn btn--ghost" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn btn--life" disabled={busy}>
            {busy ? 'Pushing…' : error ? 'Retry push' : 'Push'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
