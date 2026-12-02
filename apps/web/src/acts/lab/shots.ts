// Act III camera (2.5D: dollies and trucks across the layered lab).
import type { ShotSpec } from '@/lib/theatre';

export type Act3Shot = 'establishing' | 'skeleton' | 'work' | 'stitch' | 'complete';

export const ACT3_SHOTS: (ShotSpec & { id: Act3Shot })[] = [
  {
    id: 'establishing',
    letterboxed: true,
    keys: [
      { t: 0, pos: [-1.5, 3.6, 17], target: [0, 1.4, -2], fov: 42 },
      { t: 4.5, pos: [0, 2.0, 12.5], target: [0, 1.0, 0], fov: 42 },
    ],
  },
  {
    id: 'skeleton',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.6, 1.5, 6.4], target: [0, 1.0, 0], fov: 38 },
      { t: 4, pos: [0.2, 1.4, 5.4], target: [0, 1.0, 0], fov: 36 },
    ],
  },
  {
    id: 'work',
    letterboxed: false,
    keys: [
      { t: 0, pos: [0, 1.0, 11.6], target: [0, 0.7, 0], fov: 44 },
      { t: 1.2, pos: [0, 0.9, 11.4], target: [0, 0.7, 0], fov: 44 },
    ],
  },
  {
    id: 'stitch',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0, 0.9, 11.4], target: [0, 0.7, 0], fov: 44, ease: 'linear' },
      { t: 12, pos: [0, 1.1, 7.2], target: [0, 0.9, 0], fov: 40 },
    ],
  },
  {
    id: 'complete',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0, 1.1, 7.2], target: [0, 0.9, 0], fov: 40 },
      { t: 2.5, pos: [0, 1.3, 4.6], target: [0, 1.1, 0], fov: 36 },
    ],
  },
];

/** Donor slab slots around the harness (left column, right column, then bottom-left). */
export const SLAB_SLOTS: [number, number, number][] = [
  [-4.1, 3.1, 0.2],
  [4.1, 3.1, 0.2],
  [-4.1, 1.35, 0.2],
  [4.1, 1.35, 0.2],
  [-4.1, -0.4, 0.2],
  [4.1, -0.4, 0.2],
  [-4.1, -2.15, 0.2],
];

export const SKELETON_POS: [number, number, number] = [0, -0.75, 0];
export const SKELETON_SCALE = 1.55;
export const LEVER_POS: [number, number, number] = [4.1, -3.3, 0.3];
export const LAB_CAPTAIN_POS: [number, number, number] = [-6.4, -3.3, 1.5];
