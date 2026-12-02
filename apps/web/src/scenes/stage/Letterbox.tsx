import { AnimatePresence, motion } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/** Cinematic bars, 7vh top and bottom, faded over 300 ms (instant under reduced motion). */
export function Letterbox({ visible }: { visible: boolean }) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.3 };
  return (
    <AnimatePresence>
      {visible && (
        <>
          <motion.div
            key="lb-top"
            className="letterbox letterbox--top"
            data-testid="letterbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            aria-hidden
          />
          <motion.div
            key="lb-bottom"
            className="letterbox letterbox--bottom"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            aria-hidden
          />
        </>
      )}
    </AnimatePresence>
  );
}
