// Act IV 3D Creature Animator: places our articulated 3D FrankensteinModel directly on a
// sculpted 3D surgical steel operating table and drives real hierarchical joint animation
// across every milestone (dormant → convulsing → twitching → sitting_up → standing → walking → speaking).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PointLight } from 'three';
import type { AwakeningMilestone, CharacterTraits, DonorAssignment, Organ } from '@djr/shared';
import type { JawDriver } from '@/scenes/characters/lip-sync';
import { FrankensteinModel } from '@/scenes/characters/FrankensteinModel';
import { OperatingSlab3D } from '@/scenes/characters/FrankensteinProps';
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
  const auraRef = useRef<PointLight>(null);

  const donorMap = useMemo(() => {
    const out: Partial<Record<Organ, DonorAssignment>> = {};
    for (const d of donors) out[d.organ] = d;
    return out;
  }, [donors]);

  const energized = pose === 'convulsing' || pose === 'twitching';
  const surge = pose === 'convulsing' ? 1 : pose === 'twitching' ? 0.55 : 0;

  useFrame(({ clock }) => {
    if (!auraRef.current) return;
    const t = clock.elapsedTime;
    const open = jaw.value(performance.now());
    const base =
      pose === 'dormant' || pose === 'collapse'
        ? 1.8
        : pose === 'speaking'
          ? 7.2 + open * 4.5
          : energized
            ? 8.5 + (reducedMotion ? 0 : Math.sin(t * 22) * 3.5)
            : 5.2;
    auraRef.current.intensity = base;
  });

  return (
    <group position={CREATURE_ROOT} scale={CREATURE_SCALE}>
      {/* Sculpted 3D surgical steel operating table */}
      <OperatingSlab3D energized={energized} />

      {/* Full articulated 3D Frankenstein Creature awakening on the slab */}
      <FrankensteinModel
        traits={traits}
        donors={donorMap}
        pose={pose}
        jaw={jaw}
        surge={surge}
        reducedMotion={reducedMotion}
      />

      {/* Dedicated dramatic lighting tracking the awakening creature */}
      <pointLight
        ref={auraRef}
        position={[0, 2.2, 2.2]}
        color={pose === 'speaking' ? '#ffe0a8' : energized ? '#5cd8ff' : '#80c8ff'}
        intensity={4.5}
        distance={10}
      />
      <pointLight
        position={[0, 1.4, -1.6]}
        color={pose === 'speaking' ? '#f5b850' : '#30a8ff'}
        intensity={3.2}
        distance={7}
      />
    </group>
  );
}
