// Act V: a slow arc-and-push-in around the creature (≤ ±35°, 2.5D notes), 14 s.
import type { ShotSpec } from '@/lib/theatre';

const R = 6.2;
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
      { t: 0, pos: at(-35, R + 1.5, 1.6), target: [0, 1.2, 0], fov: 38 },
      { t: 5, pos: at(-10, R, 1.4), target: [0, 1.25, 0], fov: 36 },
      { t: 10, pos: at(22, R - 0.8, 1.5), target: [0, 1.35, 0], fov: 34 },
      { t: 14, pos: at(30, R - 1.6, 1.6), target: [0, 1.45, 0], fov: 32 },
    ],
  },
];

export const ORBIT_SECONDS = 14;
