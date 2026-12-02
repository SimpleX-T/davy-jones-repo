// Autopsy_Tag billboards (voyage design § 8): DOM cards anchored in 3D with drei <Html>, which
// projects them screen-aligned so they always face the camera.
import { Html } from '@react-three/drei';
import { AnimatePresence, motion } from 'framer-motion';
import type { Evidence } from '@djr/shared';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export interface AutopsyTagProps {
  evidence: Evidence;
  anchorPosition: [number, number, number];
  isHighlighted: boolean;
  visible: boolean;
  index: number;
}

export function AutopsyTag({
  evidence,
  anchorPosition,
  isHighlighted,
  visible,
  index,
}: AutopsyTagProps) {
  const reduced = useReducedMotion();
  return (
    <Html position={anchorPosition} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
      <AnimatePresence>
        {visible && (
          <motion.div
            className={`autopsy-tag${isHighlighted ? ' autopsy-tag--lit' : ''}`}
            data-testid="autopsy-tag"
            data-label={evidence.label}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: isHighlighted ? 1 : 0.78, scale: isHighlighted ? 1.1 : 1 }}
            exit={{ opacity: 0 }}
            transition={
              reduced
                ? { duration: 0 }
                : {
                    opacity: { duration: 0.4, delay: index * 0.08 },
                    scale: { type: 'spring', stiffness: 260, damping: 18 },
                  }
            }
          >
            <span className="autopsy-tag__label">{evidence.label}</span>
            <span className="autopsy-tag__value">{evidence.value}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </Html>
  );
}

/** Tags stacked to the left and right of the voyager. */
export function tagAnchors(
  count: number,
  voyager: [number, number, number],
): [number, number, number][] {
  return Array.from({ length: count }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const row = Math.floor(i / 2);
    return [voyager[0] + side * 1.55, voyager[1] + 2.3 - row * 0.56, voyager[2] + 0.2];
  });
}
