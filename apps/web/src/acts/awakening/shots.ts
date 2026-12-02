// Act IV camera: close on the slab while it lies there, rising with it as it sits and stands,
// then a close-up for its first words.
import type { ShotSpec } from '@/lib/theatre';

export type Act4Shot = 'slab' | 'rise' | 'stand' | 'speak';

export const CREATURE_SCALE = 1.4;
/** Top of the operating slab (LabEnvironment: base -3.3, height 2.35). */
export const SLAB_TOP = -0.95;
/** Root (feet) position: lying head-left, the feet sit at the slab's right end. */
export const CREATURE_ROOT: [number, number, number] = [1.3, SLAB_TOP, 0];

export const ACT4_SHOTS: (ShotSpec & { id: Act4Shot })[] = [
  {
    id: 'slab',
    letterboxed: true,
    keys: [
      { t: 0, pos: [-0.6, 0.5, 8.2], target: [0, -0.4, 0], fov: 38, ease: 'linear' },
      { t: 20, pos: [0.2, 0.4, 6.8], target: [0, -0.4, 0], fov: 36 },
    ],
  },
  {
    id: 'rise',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.2, 0.5, 7.4], target: [0.6, 0.0, 0], fov: 38 },
      { t: 3, pos: [0.4, 0.9, 8.4], target: [1.0, 0.5, 0], fov: 40 },
    ],
  },
  {
    id: 'stand',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.4, 0.9, 8.4], target: [1.0, 0.5, 0], fov: 40, ease: 'linear' },
      { t: 8, pos: [1.2, 1.0, 9.0], target: [1.6, 0.7, 0], fov: 40 },
    ],
  },
  {
    id: 'speak',
    letterboxed: true,
    keys: [
      { t: 0, pos: [1.6, 1.5, 5.6], target: [1.8, 1.4, 0], fov: 34, ease: 'linear' },
      { t: 12, pos: [1.7, 1.55, 4.6], target: [1.8, 1.45, 0], fov: 32 },
    ],
  },
];
