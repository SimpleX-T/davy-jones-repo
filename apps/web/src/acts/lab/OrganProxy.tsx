// What the user drags: the donor's sprites for one organ (limbs, jaw, or graft patches).
import type { Ref } from 'react';
import type { Group } from 'three';
import type { Organ } from '@djr/shared';
import { graftLayers, ORGAN_PARTS } from '@/scenes/characters/organs';
import type { PaperDoll } from '@/scenes/characters/paper-doll';
import { PART_SPECS } from '@/scenes/puppet/rig';
import { SpritePart } from '@/scenes/puppet/SpritePart';

export function OrganProxy({
  organ,
  doll,
  scale,
  ref,
}: {
  organ: Organ;
  doll: PaperDoll;
  scale: number;
  ref?: Ref<Group>;
}) {
  const parts = ORGAN_PARTS[organ];
  const grafts = parts.length ? [] : graftLayers(organ, doll);
  const n = parts.length || grafts.length;
  return (
    <group ref={ref} scale={scale}>
      {parts.map((p, i) => {
        const spec = PART_SPECS[p];
        const look = doll.parts[p];
        return (
          <group key={p} position={[(i - (n - 1) / 2) * 0.2, spec.size.h * 0.5, 0]}>
            <SpritePart
              id={look.base}
              size={spec.size}
              anchor={spec.anchor}
              placeholder={{ shape: spec.placeholder.shape, color: look.color }}
              renderOrder={600 + i}
            />
          </group>
        );
      })}
      {grafts.map(([, layer], i) => (
        <group
          key={layer.id + i}
          position={[layer.offset[0] * 0.3, layer.offset[1] * 0.3 - 0.05, 0]}
        >
          <SpritePart
            id={layer.id}
            size={layer.size}
            anchor={{ x: 0.5, y: 0.5 }}
            placeholder={layer.placeholder}
            renderOrder={600 + i}
          />
        </group>
      ))}
    </group>
  );
}
