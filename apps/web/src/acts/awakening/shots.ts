// Act IV camera: centered cleanly over the operating slab while the creature lies on top of it,
// tracking smoothly upward as it sits up, stands, walks, and speaks its first words.
import type { ShotSpec } from '@/lib/theatre';

export type Act4Shot = 'slab' | 'rise' | 'stand' | 'speak';

export const CREATURE_SCALE = 1.05;
/** Center of the operating slab surface in the lab backdrop. */
export const SLAB_TOP = -1.32;
/** Creature pivot centered directly over the operating table (x = 0). */
export const CREATURE_ROOT: [number, number, number] = [0, SLAB_TOP, 0.2];

export const ACT4_SHOTS: (ShotSpec & { id: Act4Shot })[] = [
  {
    id: 'slab',
    letterboxed: true,
    keys: [
      { t: 0, pos: [-0.3, 0.4, 8.6], target: [0, -0.35, 0], fov: 38, ease: 'linear' },
      { t: 20, pos: [0.2, 0.35, 7.6], target: [0, -0.35, 0], fov: 36 },
    ],
  },
  {
    id: 'rise',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.1, 0.5, 8.0], target: [0, 0.1, 0], fov: 38 },
      { t: 3, pos: [0.25, 0.85, 8.6], target: [0, 0.45, 0], fov: 40 },
    ],
  },
  {
    id: 'stand',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.2, 0.85, 8.8], target: [0, 0.55, 0], fov: 40, ease: 'linear' },
      { t: 8, pos: [0.45, 0.95, 9.2], target: [0, 0.65, 0], fov: 40 },
    ],
  },
  {
    id: 'speak',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.25, 1.15, 7.2], target: [0, 0.95, 0], fov: 36, ease: 'linear' },
      { t: 12, pos: [0.35, 1.2, 6.4], target: [0, 1.0, 0], fov: 34 },
    ],
  },
];
