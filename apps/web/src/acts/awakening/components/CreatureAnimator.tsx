// Act IV Creature Animator: centers our bespoke gothic /assets/art/creature-body.png directly ON
// TOP of the steel operating slab (center pivot) and lifts it straight upright through every
// physical milestone (dormant → convulsing → twitching → sitting_up → standing → walking → speaking).
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import type { Group, PointLight } from 'three';
import type { AwakeningMilestone, CharacterTraits, DonorAssignment } from '@djr/shared';
import type { JawDriver } from '@/scenes/characters/lip-sync';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { CREATURE_ROOT, CREATURE_SCALE } from '../shots';

export type CreaturePose = AwakeningMilestone | 'dormant' | 'collapse';

export interface CreatureAnimatorProps {
  traits: CharacterTraits;
  donors: readonly DonorAssignment[];
  pose: CreaturePose;
  jaw: JawDriver;
  reducedMotion: boolean;
}

const POSE_TINT: Record<CreaturePose, string> = {
  dormant: '#788890',
  collapse: '#6b5a5a',
  convulsing: '#8ec4ee',
  twitching: '#9cb8ce',
  sitting_up: '#c0c4ca',
  standing: '#e2e0dc',
  walking: '#f2eee6',
  speaking: '#fff7ea',
};

export function CreatureAnimator({ pose, jaw, reducedMotion }: CreatureAnimatorProps) {
  const rootRef = useRef<Group>(null);
  const auraRef = useRef<PointLight>(null);

  useEffect(() => {
    const g = rootRef.current;
    if (!g) return;
    gsap.killTweensOf(g.position);
    gsap.killTweensOf(g.rotation);
    gsap.killTweensOf(g.scale);

    const dur = reducedMotion ? 0.05 : 1.05;
    switch (pose) {
      case 'dormant':
        // Lying horizontally right across the center of the steel operating table.
        gsap.to(g.position, { x: 0, y: 0.12, duration: dur });
        gsap.to(g.rotation, { z: Math.PI / 2, duration: dur });
        gsap.to(g.scale, { x: 0.92, y: 0.92, z: 0.92, duration: dur });
        break;
      case 'collapse':
        gsap.to(g.position, { x: 0, y: 0.05, duration: dur, ease: 'power3.in' });
        gsap.to(g.rotation, { z: Math.PI / 2 + 0.06, duration: dur, ease: 'bounce.out' });
        break;
      case 'convulsing':
        gsap.to(g.position, { x: 0, y: 0.24, duration: 0.22 });
        gsap.to(g.rotation, {
          z: Math.PI / 2 - 0.14,
          duration: 0.09,
          yoyo: true,
          repeat: reducedMotion ? 0 : 10,
        });
        break;
      case 'twitching':
        gsap.to(g.position, { x: 0, y: 0.34, duration: 0.4 });
        gsap.to(g.rotation, {
          z: Math.PI / 2 - 0.32,
          duration: 0.2,
          yoyo: true,
          repeat: reducedMotion ? 0 : 4,
        });
        break;
      case 'sitting_up':
        gsap.to(g.position, { x: 0, y: 0.85, duration: dur, ease: 'power2.out' });
        gsap.to(g.rotation, { z: 0.36, duration: dur, ease: 'power2.out' });
        gsap.to(g.scale, { x: 0.98, y: 0.98, z: 0.98, duration: dur });
        break;
      case 'standing':
        gsap.to(g.position, { x: 0, y: 1.48, duration: dur, ease: 'power2.out' });
        gsap.to(g.rotation, { z: 0, duration: dur, ease: 'power2.out' });
        gsap.to(g.scale, { x: 1.04, y: 1.04, z: 1.04, duration: dur });
        break;
      case 'walking':
        gsap.to(g.position, { x: 0, y: 1.54, duration: dur, ease: 'power2.out' });
        gsap.to(g.rotation, { z: 0, duration: 0.4 });
        gsap.to(g.scale, { x: 1.08, y: 1.08, z: 1.08, duration: dur });
        break;
      case 'speaking':
        gsap.to(g.position, { x: 0, y: 1.62, duration: dur, ease: 'power2.out' });
        gsap.to(g.rotation, { z: 0, duration: 0.4 });
        gsap.to(g.scale, { x: 1.12, y: 1.12, z: 1.12, duration: dur });
        break;
    }
  }, [pose, reducedMotion]);

  useFrame(({ clock }) => {
    const g = rootRef.current;
    if (!g || reducedMotion) return;
    const t = clock.elapsedTime;
    if (pose === 'walking') {
      g.rotation.z = Math.sin(t * 2.8) * 0.035;
      g.position.y = 1.54 + Math.abs(Math.sin(t * 2.8)) * 0.06;
    } else if (pose === 'speaking') {
      const open = jaw.value(performance.now());
      g.scale.y = 1.12 + open * 0.025;
      if (auraRef.current) auraRef.current.intensity = 6 + open * 4;
    }
  });

  return (
    <group position={CREATURE_ROOT} scale={CREATURE_SCALE}>
      <group ref={rootRef} position={[0, 0.12, 0]} rotation={[0, 0, Math.PI / 2]}>
        {/* Center-pivoted sprite (width 1.48, height 2.85) so rotating lies cleanly on the table */}
        <GothicSprite
          src="/assets/art/creature-body.png"
          width={1.48}
          height={2.85}
          anchor={[0.5, 0.5]}
          tint={POSE_TINT[pose]}
          breathe={pose === 'standing' || pose === 'speaking'}
          renderOrder={310}
          reducedMotion={reducedMotion}
        />
        <pointLight
          ref={auraRef}
          position={[0, 0.3, 0.9]}
          color={pose === 'speaking' ? '#ffe0a8' : '#30b0ff'}
          intensity={pose === 'dormant' ? 1.8 : pose === 'speaking' ? 7 : 4.5}
          distance={8}
        />
      </group>
    </group>
  );
}
