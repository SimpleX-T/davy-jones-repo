// What the user drags in Act III: a live glowing 3D sculpted organ specimen
// that flies cleanly from the slab onto the 3D Frankenstein creature's socket!
import type { Ref } from 'react';
import type { Group } from 'three';
import type { Organ } from '@djr/shared';
import type { PaperDoll } from '@/scenes/characters/paper-doll';
import { DonorOrganSculpt3D } from '@/scenes/characters/FrankensteinProps';
import { ORGAN_COLOURS } from '@/scenes/characters/organs';

export function OrganProxy({
  organ,
  scale,
  ref,
}: {
  organ: Organ;
  doll: PaperDoll;
  scale: number;
  ref?: Ref<Group>;
}) {
  return (
    <group ref={ref} scale={scale * 0.95}>
      <DonorOrganSculpt3D organ={organ} hovered scale={1} />
      <pointLight color={ORGAN_COLOURS[organ]} intensity={3.5} distance={4} />
    </group>
  );
}
