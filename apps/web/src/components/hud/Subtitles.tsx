import { AnimatePresence, motion } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { currentLine, useNarration } from '@/state/narration';
import { useSettings } from '@/state/settings';

/** Always-available subtitles (voyage Req 10.8). AA contrast: #f2f4f8 on #05070c ≥ 15:1. */
export function Subtitles() {
  const line = useNarration(currentLine);
  const speaker = useNarration((s) => s.speaker);
  const error = useNarration((s) => s.error);
  const enabled = useSettings((s) => s.subtitles);
  const reduced = useReducedMotion();
  const text = line?.text ?? (error && !line ? error : null);
  if (!enabled) return null;
  return (
    <div className="subtitles" aria-live="polite" data-testid="subtitles">
      <AnimatePresence mode="wait">
        {text && (
          <motion.p
            key={text}
            className={`subtitles__line subtitles__line--${speaker}`}
            initial={{ opacity: 0, y: reduced ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.25 }}
          >
            <span className="subtitles__speaker">
              {speaker === 'captain' ? 'Captain' : 'Creature'}
            </span>
            {text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
