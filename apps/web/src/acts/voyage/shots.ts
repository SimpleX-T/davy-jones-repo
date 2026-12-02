// Act II camera shots (voyage Req 4.2; 2.5D notes: dollies, trucks and shallow arcs that show off
// the parallax stack — no orbits). World layout: water at y=0, captain on the deck at the left
// foreground, the voyager rising at VOYAGER_POS in front of its wreck.
import type { ShotSpec, Vec3 } from '@/lib/theatre';

export const VOYAGER_POS: Vec3 = [1.25, 0.25, -2.6];
export const CAPTAIN_POS: Vec3 = [-1.75, 0.42, 3.4];
export const WRECK_POS: Vec3 = [3.2, 0, -7.5];

const face: Vec3 = [VOYAGER_POS[0], VOYAGER_POS[1] + 1.45, VOYAGER_POS[2]];
const chest: Vec3 = [VOYAGER_POS[0], VOYAGER_POS[1] + 1.1, VOYAGER_POS[2]];

export type Act2Shot =
  'establishing' | 'travel' | 'rise' | 'over-the-shoulder' | 'close-up' | 'insert' | 'push-in';

export const ACT2_SHOTS: (ShotSpec & { id: Act2Shot })[] = [
  {
    id: 'establishing',
    letterboxed: true,
    keys: [
      { t: 0, pos: [-1.5, 4.6, 17], target: [0.6, 1.0, -6], fov: 44, ease: 'linear' },
      { t: 4, pos: [0.5, 4.2, 16], target: [0.8, 1.0, -6], fov: 44 },
    ],
  },
  {
    id: 'travel',
    letterboxed: true,
    keys: [
      { t: 0, pos: [-3.2, 2.6, 26], target: [0.2, 1.3, -6], fov: 42, ease: 'linear' },
      { t: 5, pos: [-1.6, 2.3, 16], target: [0.6, 1.2, -5], fov: 40 },
      { t: 8, pos: [-0.8, 2.1, 10.5], target: [1.0, 1.1, -4], fov: 40 },
    ],
  },
  {
    id: 'rise',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.3, 0.75, 6.8], target: [VOYAGER_POS[0], 0.2, VOYAGER_POS[2]], fov: 38 },
      { t: 3, pos: [0.5, 1.75, 6.0], target: chest, fov: 36 },
    ],
  },
  {
    id: 'over-the-shoulder',
    letterboxed: true,
    keys: [
      { t: 0, pos: [-0.9, 2.4, 9.8], target: [1.1, 1.4, -2.6], fov: 38, ease: 'linear' },
      { t: 24, pos: [-0.5, 2.3, 9.0], target: [1.2, 1.4, -2.6], fov: 36 },
    ],
  },
  {
    id: 'close-up',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0.7, 1.9, 3.4], target: face, fov: 32, ease: 'linear' },
      { t: 12, pos: [0.95, 1.85, 2.8], target: face, fov: 30 },
    ],
  },
  {
    id: 'insert',
    letterboxed: true,
    keys: [
      { t: 0, pos: [2.2, 2.0, 3.2], target: [2.0, 1.7, -2.4], fov: 34, ease: 'linear' },
      { t: 6, pos: [2.35, 1.95, 2.7], target: [2.1, 1.7, -2.4], fov: 32 },
    ],
  },
  {
    id: 'push-in',
    letterboxed: false,
    keys: [
      { t: 0, pos: [-1.4, 2.4, 11.5], target: [0.7, 1.2, -2.6], fov: 40 },
      { t: 4, pos: [-0.7, 2.2, 9.8], target: [0.9, 1.25, -2.6], fov: 38 },
    ],
  },
];

/** Shot per narration line: evidence moments cut in close, the rest stay over the shoulder. */
export function shotForLine(evidenceLabels: string[], index: number): Act2Shot {
  if (evidenceLabels.length >= 2) return 'close-up';
  if (evidenceLabels.length === 1) return index % 2 === 0 ? 'insert' : 'close-up';
  return 'over-the-shoulder';
}
