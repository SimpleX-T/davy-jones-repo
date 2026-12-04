// Wreath share panel (lab Req 10.7): the Epitaph_Card, a copy-link button and share links.
import { useEffect, useRef, useState } from 'react';
import type { WreathResult } from '@/lib/api';
import { trapTab } from '@/lib/focus-trap';

export function WreathSharePanel({
  repoId,
  result,
  onClose,
}: {
  repoId: string;
  result: WreathResult;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  const text = `A wreath for ${repoId}, laid at Davy Jones' Repo`;
  const link = result.shareUrl;
  const share = [
    [
      'X',
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`,
    ],
    ['Bluesky', `https://bsky.app/intent/compose?text=${encodeURIComponent(`${text} ${link}`)}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`],
  ] as const;
  return (
    <dialog
      ref={dialog}
      onKeyDown={trapTab}
      className="modal modal--rest modal--wreath"
      aria-labelledby="wreath-title"
      data-testid="wreath-panel"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="wreath-title">A wreath for {repoId}</h2>
      <img
        className="epitaph-card"
        src={result.cardUrl}
        alt={`Epitaph card for ${repoId}`}
        width={1200}
        height={630}
      />
      <div className="modal__row modal__row--share">
        <button
          type="button"
          className="btn"
          onClick={() =>
            void navigator.clipboard.writeText(link).then(
              () => setCopied('done'),
              () => setCopied('failed'),
            )
          }
          data-testid="copy-link"
        >
          {copied === 'done'
            ? 'Link copied'
            : copied === 'failed'
              ? 'Copy failed — select the link'
              : 'Copy link'}
        </button>
        {share.map(([name, href]) => (
          <a key={name} className="btn btn--ghost" href={href} target="_blank" rel="noreferrer">
            Share on {name}
          </a>
        ))}
      </div>
      <p className="modal__hint">
        <a href={link}>{link}</a>
      </p>
      <div className="modal__row">
        <button
          type="button"
          className="btn btn--life"
          onClick={onClose}
          data-testid="wreath-close"
        >
          Sail on
        </button>
      </div>
    </dialog>
  );
}
