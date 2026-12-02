// How the seven Organs map onto the shared 2D rig (lab-and-reveal 2.5D notes).
// The creature keeps the skeleton's head and torso (VISION § 4), so:
//  - Arms, Legs and Voice SWAP whole parts for the donor's (outfit and skin tone kept);
//  - Face, Eyes, Brain and Heart are GRAFTS: donor-skin patches sewn onto the skeleton's head or
//    torso, so the original voyager's face stays recognisable.
// See the Implementation notes in lab-and-reveal/design.md.
import type { Organ, OrganStatus } from '@djr/shared';
import type { BodyPart, BoneName } from '@/lib/sprite-manifest';
import { mixHex, type LayerSpec, type PaperDoll } from './paper-doll';

export const ORGAN_PARTS: Record<Organ, BodyPart[]> = {
  Arms: ['upperArmL', 'lowerArmL', 'upperArmR', 'lowerArmR'],
  Legs: ['legL', 'legR'],
  Voice: ['jaw'],
  Face: [],
  Eyes: [],
  Brain: [],
  Heart: [],
};

/** Where a dragged organ snaps (bone + offset in that bone's space). */
export const ORGAN_ANCHOR: Record<Organ, { bone: BoneName; offset: [number, number] }> = {
  Face: { bone: 'head', offset: [0, 0.11] },
  Eyes: { bone: 'head', offset: [0, 0.2] },
  Brain: { bone: 'head', offset: [0, 0.34] },
  Voice: { bone: 'jaw', offset: [0, -0.02] },
  Heart: { bone: 'torso', offset: [0.07, 0.42] },
  Arms: { bone: 'torso', offset: [0, 0.55] },
  Legs: { bone: 'hips', offset: [0, -0.02] },
};

/** Badge palette shared by the Diagnosis panel, toe tags and the reveal file tree. */
export const ORGAN_COLOURS: Record<Organ, string> = {
  Face: '#e0a060',
  Brain: '#c080e0',
  Heart: '#e05060',
  Arms: '#60b0e0',
  Legs: '#70c090',
  Voice: '#e0d060',
  Eyes: '#60e0d0',
};

export const STATUS_COLOURS: Record<OrganStatus, string> = {
  present: '#4caf7a',
  broken: '#e0a030',
  absent: '#e04a3a',
};

export const ORGAN_GLYPH: Record<Organ, string> = {
  Face: '☺',
  Brain: '❂',
  Heart: '♥',
  Arms: '✋',
  Legs: '⟟',
  Voice: '♪',
  Eyes: '◉',
};

/** Suture seams per organ: line segments in a bone's space. */
export interface SutureSeam {
  bone: BoneName;
  from: [number, number];
  to: [number, number];
}

export const ORGAN_SEAMS: Record<Organ, SutureSeam[]> = {
  Arms: [
    { bone: 'upperArmL', from: [-0.08, -0.01], to: [0.08, -0.01] },
    { bone: 'upperArmR', from: [-0.08, -0.01], to: [0.08, -0.01] },
  ],
  Legs: [
    { bone: 'legL', from: [-0.1, -0.02], to: [0.1, -0.02] },
    { bone: 'legR', from: [-0.1, -0.02], to: [0.1, -0.02] },
  ],
  Voice: [{ bone: 'jaw', from: [-0.11, 0.0], to: [0.11, 0.0] }],
  Face: [
    { bone: 'head', from: [-0.13, 0.13], to: [0.0, 0.04] },
    { bone: 'head', from: [0.0, 0.04], to: [0.13, 0.13] },
  ],
  Eyes: [{ bone: 'head', from: [-0.13, 0.245], to: [0.13, 0.245] }],
  Brain: [{ bone: 'head', from: [-0.17, 0.29], to: [0.17, 0.29] }],
  Heart: [
    { bone: 'torso', from: [-0.01, 0.42], to: [0.15, 0.42] },
    { bone: 'torso', from: [0.07, 0.34], to: [0.07, 0.5] },
  ],
};

/** Graft patches for head/torso organs, in the donor's skin (no colour correction, Req 6.9). */
export function graftLayers(organ: Organ, donor: PaperDoll): [BodyPart, LayerSpec][] {
  const skin = donor.skin;
  const g = (
    variant: string,
    bone: BodyPart,
    offset: [number, number],
    w: number,
    h: number,
    color = skin,
  ): [BodyPart, LayerSpec] => [
    bone,
    {
      id: `layers/graft/${variant}/${bone}`,
      kind: 'graft',
      offset,
      size: { w, h },
      placeholder: { shape: 'oval', color },
    },
  ];
  switch (organ) {
    case 'Face':
      return [g('face', 'head', [0, 0.11], 0.27, 0.15)];
    case 'Eyes': {
      const eyes = donor.parts.head.layers.filter((l) => l.kind === 'face' && l.id.includes('eye'));
      return [
        g('eyes', 'head', [0, 0.2], 0.26, 0.085),
        ...eyes.map((l): [BodyPart, LayerSpec] => ['head', { ...l, kind: 'graft' }]),
      ];
    }
    case 'Brain':
      return [
        g('brain', 'head', [0, 0.33], 0.35, 0.11),
        g('brain-vein', 'head', [0.04, 0.34], 0.12, 0.025, mixHex(skin, '#a03040', 0.5)),
      ];
    case 'Heart':
      return [
        g('heart', 'torso', [0.07, 0.42], 0.16, 0.16),
        g('heart-glow', 'torso', [0.07, 0.42], 0.06, 0.06, '#c03040'),
      ];
    default:
      return [];
  }
}

export function isGraft(organ: Organ): boolean {
  return ORGAN_PARTS[organ].length === 0;
}
