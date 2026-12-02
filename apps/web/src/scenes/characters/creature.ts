// Creature composition: the skeleton's puppet + each attached donor's limbs or grafts.
// Pure, so the lab, the awakening and the reveal all build the same creature.
import { ORGANS, type Organ } from '@djr/shared';
import type { BodyPart } from '@/lib/sprite-manifest';
import { graftLayers, ORGAN_PARTS } from './organs';
import type { LayerSpec, PaperDoll, PartLook } from './paper-doll';

export interface CreatureComposition {
  hidden: BodyPart[];
  overrides: Partial<Record<BodyPart, PartLook>>;
  extraLayers: [BodyPart, LayerSpec][];
}

/**
 * @param missing organs the skeleton lacks (diagnosis `broken` or `absent`)
 * @param attached donor dolls for organs already stitched on
 */
export function composeCreature(
  missing: ReadonlySet<Organ>,
  attached: ReadonlyMap<Organ, PaperDoll>,
): CreatureComposition {
  const hidden: BodyPart[] = [];
  const overrides: Partial<Record<BodyPart, PartLook>> = {};
  const extraLayers: [BodyPart, LayerSpec][] = [];
  for (const organ of ORGANS) {
    const donor = attached.get(organ);
    const parts = ORGAN_PARTS[organ];
    if (donor) {
      // Donor outfit and skin tone are kept as-is: the mismatch is the point (Req 6.9).
      for (const p of parts) overrides[p] = donor.parts[p];
      extraLayers.push(...graftLayers(organ, donor));
    } else if (missing.has(organ)) {
      hidden.push(...parts);
    }
  }
  return { hidden, overrides, extraLayers };
}
