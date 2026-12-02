// Diagnosis_Panel (lab Req 3.4–3.5, 6.7, 18.1): seven organ rows with colour-coded status badges
// and the rationale on hover/focus. Enter/Space on a row that needs a donor attaches it (the
// keyboard path for drag-to-attach). "Got it" collapses the panel to a bar of organ chips, which
// keep the same keyboard behaviour.
import { useState } from 'react';
import { motion } from 'framer-motion';
import { DIAGNOSIS_KEY, ORGANS, type Diagnosis, type Organ } from '@djr/shared';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { ORGAN_COLOURS, ORGAN_GLYPH, STATUS_COLOURS } from '@/scenes/characters/organs';

export interface DiagnosisPanelProps {
  diagnosis: Diagnosis | null;
  expanded: boolean;
  attachedOrgans: readonly Organ[];
  /** Organs that have a donor waiting on a slab. */
  attachable: ReadonlySet<Organ>;
  canAttach: boolean;
  onAttach: (organ: Organ) => void;
  onDismiss: () => void;
  onExpand: () => void;
}

export function DiagnosisPanel({
  diagnosis,
  expanded,
  attachedOrgans,
  attachable,
  canAttach,
  onAttach,
  onDismiss,
  onExpand,
}: DiagnosisPanelProps) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState<Organ | null>(null);

  if (!diagnosis) {
    return (
      <div className="diagnosis diagnosis--loading" role="status" data-testid="diagnosis">
        Examining the body…
      </div>
    );
  }

  const row = (organ: Organ) => {
    const d = diagnosis[DIAGNOSIS_KEY[organ]];
    const attached = attachedOrgans.includes(organ);
    const can = canAttach && !attached && attachable.has(organ);
    const activate = () => {
      if (can) onAttach(organ);
      else setOpen((o) => (o === organ ? null : organ));
    };
    return (
      <li key={organ}>
        <button
          type="button"
          className={`organ-row${attached ? ' organ-row--attached' : ''}${open === organ ? ' organ-row--open' : ''}`}
          data-organ={organ}
          data-status={d.status}
          aria-expanded={expanded ? open === organ : undefined}
          aria-label={`${organ}: ${attached ? 'attached' : d.status}. ${d.rationale}${can ? ' Press Enter to attach the donor.' : ''}`}
          onMouseEnter={() => setOpen(organ)}
          onMouseLeave={() => setOpen((o) => (o === organ ? null : o))}
          onFocus={() => setOpen(organ)}
          onBlur={() => setOpen((o) => (o === organ ? null : o))}
          onClick={activate}
        >
          <span className="organ-row__glyph" style={{ color: ORGAN_COLOURS[organ] }} aria-hidden>
            {ORGAN_GLYPH[organ]}
          </span>
          <span className="organ-row__name">{organ}</span>
          <span
            className="organ-row__badge"
            style={{ background: attached ? '#00aaff' : STATUS_COLOURS[d.status] }}
          >
            {attached ? 'stitched' : d.status}
          </span>
          {expanded && open === organ && <span className="organ-row__why">{d.rationale}</span>}
          {can && expanded && <span className="organ-row__hint">Enter to attach</span>}
        </button>
      </li>
    );
  };

  if (!expanded) {
    return (
      <nav className="organ-bar" aria-label="Organs" data-testid="organ-bar">
        <ul>{ORGANS.map(row)}</ul>
        <button type="button" className="btn btn--ghost organ-bar__more" onClick={onExpand}>
          Diagnosis
        </button>
        {open && <p className="organ-bar__why">{diagnosis[DIAGNOSIS_KEY[open]].rationale}</p>}
      </nav>
    );
  }

  return (
    <motion.aside
      className="diagnosis"
      data-testid="diagnosis"
      aria-label="Diagnosis"
      initial={reduced ? false : { opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35 }}
    >
      <h2>Diagnosis</h2>
      <p className="diagnosis__sub">{diagnosis.repoId}</p>
      <ul>{ORGANS.map(row)}</ul>
      <button type="button" className="btn" onClick={onDismiss} data-testid="diagnosis-dismiss">
        Got it
      </button>
    </motion.aside>
  );
}
