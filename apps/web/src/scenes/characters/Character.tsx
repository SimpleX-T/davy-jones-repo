// Character_Renderer (voyage design § 5, 2.5D): CharacterTraits → paper-doll puppet with the
// sprite ghost shader, donor body-part overrides and crew silhouettes.
import { useMemo, useRef, type ReactNode, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import type { CharacterTraits } from '@djr/shared';
import type { BodyPart, BoneName } from '@/lib/sprite-manifest';
import { Puppet, type PuppetHandle } from '@/scenes/puppet/Puppet';
import { buildPaperDoll, simplifyDoll, type PartLook } from './paper-doll';

/** voyage design § 5: the 3D part names, mapped onto 2D parts (2.5D notes). */
export type BodyPartOverridePart = 'head' | 'torso' | 'arm-l' | 'arm-r' | 'leg-l' | 'leg-r' | 'jaw';

export interface BodyPartOverride {
  part: BodyPartOverridePart;
  donorTraits: CharacterTraits;
}

export const OVERRIDE_PARTS: Record<BodyPartOverridePart, BodyPart[]> = {
  head: ['head'],
  jaw: ['jaw'],
  torso: ['torso'],
  'arm-l': ['upperArmL', 'lowerArmL'],
  'arm-r': ['upperArmR', 'lowerArmR'],
  'leg-l': ['legL'],
  'leg-r': ['legR'],
};

/** Behind and to the sides of the voyager (voyage design § 7). */
export const SILHOUETTE_OFFSETS: [number, number, number][] = [
  [0, 0, -1.2],
  [-0.8, 0, -1.0],
  [0.8, 0, -1.0],
  [-1.4, 0, -0.8],
  [1.4, 0, -0.8],
];

export function silhouetteOpacity(count: number): number {
  return count >= 5 ? 0.35 : 0.25;
}

export interface CharacterProps {
  traits: CharacterTraits;
  /** true → sprite ghost shader. */
  isVoyager?: boolean;
  bodyPartOverrides?: BodyPartOverride[];
  hidden?: readonly BodyPart[];
  boneChildren?: Partial<Record<BoneName, ReactNode>>;
  /** Draw fewer detail layers (distant donors). */
  lowDetail?: boolean;
  showCrew?: boolean;
  position?: [number, number, number];
  rotation?: number;
  scale?: number;
  idle?: boolean;
  reducedMotion?: boolean;
  renderOrderBase?: number;
  ref?: Ref<PuppetHandle>;
}

export function Character({
  traits,
  isVoyager = true,
  bodyPartOverrides = [],
  hidden,
  boneChildren,
  lowDetail = false,
  showCrew = true,
  position = [0, 0, 0],
  rotation = 0,
  scale = 1,
  idle = true,
  reducedMotion = false,
  renderOrderBase = 100,
  ref,
}: CharacterProps) {
  const doll = useMemo(() => {
    const d = buildPaperDoll(traits);
    return lowDetail ? simplifyDoll(d) : d;
  }, [traits, lowDetail]);

  const overrides = useMemo(() => {
    const out: Partial<Record<BodyPart, PartLook>> = {};
    for (const o of bodyPartOverrides) {
      const donor = buildPaperDoll(o.donorTraits);
      for (const p of OVERRIDE_PARTS[o.part]) out[p] = donor.parts[p];
    }
    return out;
  }, [bodyPartOverrides]);

  const crewDoll = useMemo(() => simplifyDoll(doll, []), [doll]);
  const crewCount = showCrew ? traits.crewSilhouettes : 0;
  const crewRefs = useRef<(PuppetHandle | null)[]>([]);

  // Count 5: a slow breathing/sway on the silhouettes' hips suggests a crowd (Req 9.4).
  useFrame(({ clock }) => {
    if (crewCount !== 5 || reducedMotion) return;
    const t = clock.getElapsedTime();
    crewRefs.current.forEach((h, i) => {
      const hips = h?.bones.hips;
      if (hips) hips.rotation.z = Math.sin(t * 0.4 + i * 1.1) * 0.04;
    });
  });

  const ghost = { driftFrequency: traits.vertexDriftFrequency };
  return (
    <group position={position} rotation-z={rotation}>
      {SILHOUETTE_OFFSETS.slice(0, crewCount).map((off, i) => (
        <Puppet
          key={i}
          ref={(h) => {
            crewRefs.current[i] = h;
          }}
          doll={crewDoll}
          look="silhouette"
          ghost={{ ...ghost, opacity: silhouetteOpacity(crewCount) }}
          position={[off[0] * scale, off[1], off[2]]}
          scale={scale * 0.96}
          flip={i % 2 === 1}
          idle={false}
          reducedMotion={reducedMotion}
          renderOrderBase={renderOrderBase - 60 - i * 12}
        />
      ))}
      <Puppet
        ref={ref}
        doll={doll}
        look={isVoyager ? 'ghost' : 'lit'}
        ghost={ghost}
        overrides={overrides}
        hidden={hidden}
        boneChildren={boneChildren}
        scale={scale}
        idle={idle}
        reducedMotion={reducedMotion}
        renderOrderBase={renderOrderBase}
      />
    </group>
  );
}
