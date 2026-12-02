// GSAP pose helpers for the 2D puppet. Poses are offsets from each bone's rest joint.
import gsap from 'gsap';
import type { Group } from 'three';
import type { BoneName } from '@/lib/sprite-manifest';

export interface BonePose {
  /** Rotation around the view axis, radians. */
  rot?: number;
  /** Offset from the rest joint, world units. */
  dx?: number;
  dy?: number;
}

export type Pose = Partial<Record<BoneName, BonePose>>;
type Bones = Partial<Record<BoneName, Group>>;

interface Rest {
  x: number;
  y: number;
  rot: number;
}

function restOf(g: Group): Rest {
  return (g.userData.rest as Rest | undefined) ?? { x: g.position.x, y: g.position.y, rot: 0 };
}

/** Tween every bone named in `pose` (others return to rest when `resetOthers`). */
export function applyPose(
  bones: Bones,
  pose: Pose,
  { duration = 0.4, ease = 'power2.inOut', resetOthers = false } = {},
): gsap.core.Timeline {
  const tl = gsap.timeline();
  for (const [name, g] of Object.entries(bones) as [BoneName, Group | undefined][]) {
    if (!g) continue;
    const p = pose[name];
    if (!p && !resetOthers) continue;
    const rest = restOf(g);
    tl.to(g.rotation, { z: rest.rot + (p?.rot ?? 0), duration, ease }, 0);
    tl.to(g.position, { x: rest.x + (p?.dx ?? 0), y: rest.y + (p?.dy ?? 0), duration, ease }, 0);
  }
  return tl;
}

/** Breathing idle: slow, small, out of phase. Reduced motion → nearly still. */
export function idleSway(bones: Bones, { reducedMotion = false } = {}): gsap.core.Timeline {
  const amp = reducedMotion ? 0.15 : 1;
  const tl = gsap.timeline({ repeat: -1, yoyo: true, defaults: { ease: 'sine.inOut' } });
  const sway = (name: BoneName, rot: number, duration: number, at: number) => {
    const g = bones[name];
    if (g) tl.to(g.rotation, { z: restOf(g).rot + rot * amp, duration }, at);
  };
  sway('torso', 0.02, 2.4, 0);
  sway('head', -0.04, 2.1, 0.3);
  sway('upperArmL', 0.05, 2.6, 0.1);
  sway('upperArmR', -0.05, 2.5, 0.2);
  sway('lowerArmL', 0.04, 2.2, 0.4);
  sway('lowerArmR', -0.03, 2.3, 0.5);
  const hips = bones.hips;
  if (hips) tl.to(hips.position, { y: restOf(hips).y + 0.012 * amp, duration: 2.4 }, 0);
  return tl;
}
