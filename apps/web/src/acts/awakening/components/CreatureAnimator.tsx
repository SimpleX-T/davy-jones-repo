// The creature on the slab (awakening task 14): milestones only ever advance, and each one plays
// its GSAP pose timeline on the cut-out rig (lying → convulsing → twitching → sitting up →
// standing → walking → speaking). The jaw follows the creature's spoken line.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { AwakeningMilestone, CharacterTraits, DonorAssignment, Organ } from '@djr/shared';
import { applyJaw } from '@/scenes/characters/Captain';
import { composeCreature } from '@/scenes/characters/creature';
import { buildPaperDoll } from '@/scenes/characters/paper-doll';
import type { JawDriver } from '@/scenes/characters/lip-sync';
import { milestoneTimeline } from '@/scenes/puppet/poses';
import { Puppet, type PuppetHandle } from '@/scenes/puppet/Puppet';
import { CREATURE_ROOT, CREATURE_SCALE } from '../shots';

export type CreaturePose = AwakeningMilestone | 'dormant' | 'collapse';

export interface CreatureAnimatorProps {
  traits: CharacterTraits;
  donors: readonly DonorAssignment[];
  pose: CreaturePose;
  jaw: JawDriver;
  reducedMotion: boolean;
}

export function CreatureAnimator({
  traits,
  donors,
  pose,
  jaw,
  reducedMotion,
}: CreatureAnimatorProps) {
  const puppet = useRef<PuppetHandle>(null);
  const doll = useMemo(() => buildPaperDoll(traits), [traits]);
  const composition = useMemo(() => {
    const attached = new Map(
      donors.map((d) => [d.organ as Organ, buildPaperDoll(d.characterTraits)]),
    );
    return composeCreature(new Set(attached.keys()), attached);
  }, [donors]);

  useEffect(() => {
    const h = puppet.current;
    if (!h) return;
    h.root.userData.restY = 0;
    const tl = milestoneTimeline({ bones: h.bones, root: h.root }, pose, { reducedMotion });
    return () => {
      tl.kill();
    };
  }, [pose, reducedMotion]);

  useFrame(() => {
    const j = puppet.current?.bones.jaw;
    if (j && pose === 'speaking') applyJaw(j, jaw.value(performance.now()));
  });

  return (
    <group position={CREATURE_ROOT}>
      <Puppet
        ref={puppet}
        doll={doll}
        look="creature"
        ghost={{ driftFrequency: traits.vertexDriftFrequency }}
        hidden={composition.hidden}
        overrides={composition.overrides}
        extraLayers={composition.extraLayers}
        scale={CREATURE_SCALE}
        idle={false}
        reducedMotion={reducedMotion}
        renderOrderBase={300}
      />
    </group>
  );
}
