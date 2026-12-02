// Adaptive quality tier (art direction § Adaptive Quality Tiers; voyage design § useQualityTier).
// Samples FPS over 2 s windows inside the render loop. The first 10 s pick the tier; after that it
// only downgrades, so the scene never oscillates.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useSettings, type QualityTier } from '@/state/settings';

export function tierForFps(fps: number): QualityTier {
  if (fps > 55) return 'high';
  if (fps >= 45) return 'medium';
  return 'low';
}

const RANK: Record<QualityTier, number> = { low: 0, medium: 1, high: 2 };

export function QualitySampler() {
  const frames = useRef(0);
  const windowStart = useRef<number | null>(null);
  const started = useRef<number | null>(null);

  useFrame(() => {
    const now = performance.now();
    started.current ??= now;
    windowStart.current ??= now;
    frames.current++;
    const elapsed = now - windowStart.current;
    if (elapsed < 2000) return;
    const fps = (frames.current * 1000) / elapsed;
    frames.current = 0;
    windowStart.current = now;

    const { detectedTier, setDetectedTier, qualityOverride } = useSettings.getState();
    const next = tierForFps(fps);
    const settling = now - started.current < 10_000;
    if (next === detectedTier) return;
    if (settling || RANK[next] < RANK[detectedTier]) {
      if (RANK[next] < RANK[detectedTier]) {
        console.info(
          `[QualityTier] ${detectedTier} → ${next} (${fps.toFixed(1)} fps)${qualityOverride ? ' — override active' : ''}`,
        );
      }
      setDetectedTier(next);
    }
  });
  return null;
}
