import { motion } from 'framer-motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/** Themed loading screen: a small ship riding animated swells, with real progress (0–1). */
export function LoadingScreen({ progress, label }: { progress: number; label: string }) {
  const reduced = useReducedMotion();
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <motion.div
      className="loading"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      exit={{ opacity: 0 }}
    >
      <svg
        viewBox="0 0 200 90"
        className={reduced ? 'loading__ship' : 'loading__ship loading__ship--bob'}
        aria-hidden
      >
        <path
          d="M60 52 L140 52 L128 66 L72 66 Z"
          fill="#1a2240"
          stroke="#b8960a"
          strokeWidth="1.2"
        />
        <path d="M99 14 L99 52" stroke="#c8d8e8" strokeWidth="2" />
        <path d="M101 16 L130 46 L101 46 Z" fill="#c8d8e8" opacity="0.85" />
        <path d="M97 20 L76 46 L97 46 Z" fill="#c8d8e8" opacity="0.6" />
        <circle cx="134" cy="50" r="2.4" fill="#f5a830" />
      </svg>
      <svg
        viewBox="0 0 400 20"
        className={reduced ? 'loading__sea' : 'loading__sea loading__sea--roll'}
        aria-hidden
      >
        <path
          d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V20 H0 Z"
          fill="#0a2030"
        />
      </svg>
      <p className="loading__label">{label}</p>
      <div className="loading__bar">
        <div className="loading__fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="loading__pct">{pct}%</p>
    </motion.div>
  );
}
