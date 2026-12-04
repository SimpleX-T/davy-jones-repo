// Hero Captain rendered with our bespoke gothic oil-and-ink illustration (/assets/art/captain.png),
// subtle alive breathing, speaking lean/emphasis synced to jaw openness, gestures, and a warm
// flickering storm lantern light.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import type { Group, Object3D, PointLight } from 'three';
import { MAX_JAW_DROP, MAX_JAW_ROT, SILENT_JAW, type JawDriver } from './lip-sync';
import type { Gesture } from '@/scenes/puppet/poses';
import { GothicSprite } from '@/scenes/art/GothicSprite';

export interface CaptainProps {
  position?: [number, number, number];
  scale?: number;
  flip?: boolean;
  /** Jaw openness source (analyser or text-timed). */
  jaw?: JawDriver;
  /** Change `nonce` to replay the gesture. */
  gesture?: { name: Gesture; nonce: number } | null;
  reducedMotion?: boolean;
}

/** Kept exported for Puppet/Creature compatibility. */
export function applyJaw(j: Object3D, open: number): void {
  const rest = j.userData.rest as { y: number; rot: number } | undefined;
  if (!rest) return;
  j.position.y = rest.y - open * MAX_JAW_DROP;
  j.rotation.z = rest.rot + open * MAX_JAW_ROT * 0.2;
}

export function Captain({
  position = [0, 0, 0],
  scale = 1,
  flip = false,
  jaw = SILENT_JAW,
  gesture,
  reducedMotion = false,
}: CaptainProps) {
  const rootRef = useRef<Group>(null);
  const lanternRef = useRef<PointLight>(null);

  useEffect(() => {
    const g = rootRef.current;
    if (!g || !gesture || reducedMotion) return;
    const tl = gsap.timeline();
    if (gesture.name === 'point') {
      tl.to(g.rotation, { z: flip ? 0.06 : -0.06, duration: 0.35, ease: 'power2.out' })
        .to(g.position, { y: position[1] + 0.06, duration: 0.35, ease: 'power2.out' }, 0)
        .to(g.rotation, { z: 0, duration: 0.7, ease: 'power1.inOut' }, 0.8)
        .to(g.position, { y: position[1], duration: 0.7, ease: 'power1.inOut' }, 0.8);
    } else if (gesture.name === 'shrug') {
      tl.to(g.scale, { y: scale * 1.03, duration: 0.25, yoyo: true, repeat: 1 });
    }
    return () => {
      tl.kill();
    };
  }, [gesture, flip, position, scale, reducedMotion]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const open = jaw.value(performance.now());
    if (rootRef.current && !reducedMotion) {
      // Dignified, slow nautical sway and gentle speaking emphasis (no rapid jitter).
      const sway = Math.sin(t * 0.75) * 0.012;
      const talkLean = open * 0.014 * Math.sin(t * 2.8);
      rootRef.current.rotation.z = sway + talkLean;
      rootRef.current.scale.set(
        scale,
        scale * (1 + Math.sin(t * 1.2) * 0.008 + open * 0.01),
        scale,
      );
    }
    if (lanternRef.current) {
      lanternRef.current.intensity = reducedMotion
        ? 4.2
        : 4.2 + Math.sin(t * 4.2) * 0.45 + Math.sin(t * 9.3) * 0.2;
    }
  });

  // captain.png is 530x1024 (aspect ≈ 0.517). At height 2.15, width ≈ 1.11.
  return (
    <group ref={rootRef} position={position} scale={scale}>
      <GothicSprite
        src="/assets/art/captain.png"
        width={1.15}
        height={2.2}
        anchor={[0.5, 0]}
        flipX={flip}
        renderOrder={210}
        fog={false}
        reducedMotion={reducedMotion}
      />
      {/* Warm flickering glow right beside the Captain's raised brass storm lantern. */}
      <pointLight
        ref={lanternRef}
        position={[flip ? -0.45 : 0.45, 1.52, 0.4]}
        color="#ffad3b"
        intensity={4.2}
        distance={6.5}
        decay={1.4}
      />
    </group>
  );
}
