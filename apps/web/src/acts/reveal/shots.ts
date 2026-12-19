// Act V: majestic full-3D orbital cathedral reveal arc (-38° → +42°), showing off the
// sculpted 3D Frankenstein creature's glass brain dome, neck bolts, heart core, and stitched limbs.
import type { ShotSpec } from '@/lib/theatre';

const R = 7.4;
const at = (deg: number, r: number, y: number): [number, number, number] => [
  0.45 + Math.sin((deg * Math.PI) / 180) * r,
  y,
  Math.cos((deg * Math.PI) / 180) * r,
];

export const REVEAL_SHOTS: ShotSpec[] = [
  {
    id: 'reveal-orbit',
    letterboxed: true,
    keys: [
      { t: 0, pos: at(-38, R + 0.6, 1.55), target: [0.45, 1.38, 0], fov: 38 },
      { t: 5, pos: at(-10, R - 0.3, 1.45), target: [0.45, 1.38, 0], fov: 37 },
      { t: 10, pos: at(22, R - 0.5, 1.5), target: [0.45, 1.42, 0], fov: 36 },
      { t: 14, pos: at(42, R - 0.6, 1.6), target: [0.45, 1.44, 0], fov: 35 },
    ],
  },
];

export const ORBIT_SECONDS = 14;
