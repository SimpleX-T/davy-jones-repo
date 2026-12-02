import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export interface Choice {
  id: string;
  label: string;
  hint?: string;
  onSelect: () => void;
  tone?: 'default' | 'danger' | 'life';
}

/** Keyboard-first choice row: focus lands on the first choice; arrows move; Enter/Space select. */
export function ChoicePrompt({ title, choices }: { title: string; choices: Choice[] }) {
  const first = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => first.current?.focus(), []);

  return (
    <motion.div
      className="choices"
      role="group"
      aria-label={title}
      initial={{ opacity: 0, y: reduced ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.35 }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const buttons = [...e.currentTarget.querySelectorAll('button')];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
        next?.focus();
        e.preventDefault();
      }}
    >
      <p className="choices__title">{title}</p>
      <div className="choices__row">
        {choices.map((c, i) => (
          <button
            key={c.id}
            ref={i === 0 ? first : undefined}
            type="button"
            className={`btn btn--choice btn--${c.tone ?? 'default'}`}
            data-choice={c.id}
            onClick={c.onSelect}
          >
            {c.label}
            {c.hint && <small>{c.hint}</small>}
          </button>
        ))}
      </div>
    </motion.div>
  );
}
