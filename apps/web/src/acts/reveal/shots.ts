// Act V: majestic full-body theatrical reveal arc (±22°), framed so the entire creature fits
// cleanly head-to-toe inside the letterboxed spotlight without clipping head or boots.
import type { ShotSpec } from '@/lib/theatre';

const R = 7.8;
const at = (deg: number, r: number, y: number): [number, number, number] => [
  Math.sin((deg * Math.PI) / 180) * r,
  y,
  Math.cos((deg * Math.PI) / 180) * r,
];

export const REVEAL_SHOTS: ShotSpec[] = [
  {
    id: 'reveal-orbit',
    letterboxed: true,
    keys: [
      { t: 0, pos: at(-20, R + 0.8, 1.35), target: [0, 1.32, 0], fov: 38 },
      { t: 5, pos: at(-6, R, 1.32), target: [0, 1.32, 0], fov: 37 },
      { t: 10, pos: at(12, R - 0.5, 1.35), target: [0, 1.32, 0], fov: 36 },
      { t: 14, pos: at(18, R - 0.9, 1.38), target: [0, 1.34, 0], fov: 35 },
    ],
  },
];

export const ORBIT_SECONDS = 14;
