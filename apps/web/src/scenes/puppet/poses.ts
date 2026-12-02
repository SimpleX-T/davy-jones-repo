// GSAP pose helpers for the 2D puppet. Poses are offsets from each bone's rest joint.
// The creature milestone sequences follow the awakening-loop 2.5D notes.
import gsap from 'gsap';
import type { Group } from 'three';
import type { AwakeningMilestone } from '@djr/shared';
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

// ─── Captain gestures (voyage Req 6.6) ───────────────────────────────────────

export type Gesture = 'point' | 'shrug' | 'wave' | 'laugh' | 'rest';

export const GESTURES: Record<Gesture, Pose> = {
  rest: {},
  point: {
    upperArmR: { rot: 1.9 },
    lowerArmR: { rot: 0.25 },
    head: { rot: -0.08 },
    torso: { rot: -0.03 },
  },
  shrug: {
    upperArmL: { rot: -0.5, dy: 0.04 },
    upperArmR: { rot: 0.5, dy: 0.04 },
    lowerArmL: { rot: 1.1 },
    lowerArmR: { rot: -1.1 },
    head: { rot: 0.12 },
  },
  wave: { upperArmR: { rot: 2.5 }, lowerArmR: { rot: -0.6 } },
  laugh: { head: { rot: 0.18, dy: 0.02 }, torso: { rot: -0.06 }, jaw: { dy: -0.03 } },
};

/** Play a gesture, hold it, then return to rest. */
export function gesture(
  bones: Bones,
  name: Gesture,
  { hold = 1.2, reducedMotion = false } = {},
): gsap.core.Timeline {
  const tl = gsap.timeline();
  tl.add(
    applyPose(bones, GESTURES[name], {
      duration: reducedMotion ? 0.01 : 0.45,
      ease: 'back.out(1.6)',
    }),
  );
  if (name === 'wave' && !reducedMotion && bones.lowerArmR) {
    const g = bones.lowerArmR;
    tl.to(g.rotation, {
      z: restOf(g).rot - 0.1,
      duration: 0.18,
      yoyo: true,
      repeat: 5,
      ease: 'sine.inOut',
    });
  }
  if (name === 'laugh' && !reducedMotion && bones.torso) {
    tl.to(bones.torso.position, {
      y: restOf(bones.torso).y + 0.015,
      duration: 0.09,
      yoyo: true,
      repeat: 7,
    });
  }
  tl.to({}, { duration: hold });
  tl.add(applyPose(bones, {}, { duration: reducedMotion ? 0.01 : 0.6, resetOthers: true }));
  return tl;
}

// ─── Voyager rise (voyage Req 5.2) ───────────────────────────────────────────

/** Rise from below the water to the hover height over 2–3 s, then a slow hover bob. */
export function riseFromWater(
  root: Group,
  {
    from,
    to,
    duration = 2.6,
    reducedMotion = false,
  }: { from: number; to: number; duration?: number; reducedMotion?: boolean },
): gsap.core.Timeline {
  const tl = gsap.timeline();
  root.position.y = reducedMotion ? to : from;
  if (!reducedMotion) tl.to(root.position, { y: to, duration, ease: 'power2.out' });
  if (!reducedMotion)
    tl.to(root.position, {
      y: to + 0.06,
      duration: 2.2,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: -1,
    });
  return tl;
}

// ─── Creature milestones (awakening-loop 2.5D notes) ─────────────────────────

export interface CreatureRig {
  bones: Bones;
  root: Group;
}

/** Lying on the slab: head to the left, legs to the right. */
export const LYING_ROT = Math.PI / 2;
/** Hip height on the rig; sitting drops the root by this much so the hips rest on the slab. */
const HIP_Y = 0.92;

function lie(rig: CreatureRig, tl: gsap.core.Timeline, duration: number, at = 0) {
  tl.to(rig.root.rotation, { z: LYING_ROT, duration, ease: 'power2.inOut' }, at);
  tl.to(rig.root.position, { y: rig.root.userData.restY ?? 0, duration, ease: 'power2.inOut' }, at);
}

function jitter(
  rig: CreatureRig,
  tl: gsap.core.Timeline,
  names: BoneName[],
  amp: number,
  count: number,
  step: number,
) {
  let seed = 17;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < count; i++) {
    for (const n of names) {
      const g = rig.bones[n];
      if (g)
        tl.to(
          g.rotation,
          { z: restOf(g).rot + rnd() * amp, duration: step, ease: 'none' },
          i * step,
        );
    }
  }
  for (const n of names) {
    const g = rig.bones[n];
    if (g) tl.to(g.rotation, { z: restOf(g).rot, duration: 0.2 }, count * step);
  }
}

/**
 * A GSAP timeline for one milestone. Each starts from wherever the puppet is, so ascending
 * milestones chain naturally (lying → sitting → standing → walking).
 */
export function milestoneTimeline(
  rig: CreatureRig,
  milestone: AwakeningMilestone | 'collapse' | 'dormant',
  { reducedMotion = false } = {},
): gsap.core.Timeline {
  const d = (s: number) => (reducedMotion ? 0.01 : s);
  const tl = gsap.timeline();
  const restY = (rig.root.userData.restY as number | undefined) ?? 0;
  const legs = (rot: number, duration: number, at: number) => {
    for (const n of ['legL', 'legR'] as const) {
      const g = rig.bones[n];
      if (g) tl.to(g.rotation, { z: restOf(g).rot + rot, duration, ease: 'power2.inOut' }, at);
    }
  };

  switch (milestone) {
    case 'dormant':
      lie(rig, tl, d(0.01));
      break;
    case 'convulsing':
      lie(rig, tl, d(0.3));
      if (!reducedMotion)
        jitter(
          rig,
          tl,
          ['upperArmL', 'upperArmR', 'lowerArmL', 'lowerArmR', 'legL', 'legR', 'head'],
          0.5,
          18,
          0.06,
        );
      break;
    case 'twitching':
      lie(rig, tl, d(0.3));
      if (!reducedMotion) {
        const jerk = (n: BoneName, amt: number, at: number) => {
          const g = rig.bones[n];
          if (!g) return;
          tl.to(g.rotation, { z: restOf(g).rot + amt, duration: 0.07, ease: 'power4.out' }, at);
          tl.to(g.rotation, { z: restOf(g).rot, duration: 0.35, ease: 'power2.in' }, at + 0.07);
        };
        jerk('lowerArmR', 0.6, 0.4);
        jerk('legL', -0.35, 1.3);
        jerk('head', 0.25, 2.0);
        jerk('upperArmL', -0.4, 2.7);
      }
      break;
    case 'sitting_up':
      // Torso rises from horizontal; legs stay along the slab.
      tl.to(rig.root.rotation, { z: 0, duration: d(1.6), ease: 'power2.inOut' }, 0);
      tl.to(
        rig.root.position,
        { y: restY - HIP_Y + 0.12, duration: d(1.6), ease: 'power2.inOut' },
        0,
      );
      legs(Math.PI / 2, d(1.6), 0);
      break;
    case 'standing':
      // Legs straighten, hips lift.
      tl.to(rig.root.rotation, { z: 0, duration: d(0.6) }, 0);
      legs(0, d(1.4), 0.1);
      tl.to(rig.root.position, { y: restY + 0.05, duration: d(1.4), ease: 'back.out(1.4)' }, 0.1);
      break;
    case 'walking': {
      tl.to(rig.root.rotation, { z: 0, duration: d(0.3) }, 0);
      tl.to(rig.root.position, { y: restY + 0.05, duration: d(0.3) }, 0);
      legs(0, d(0.3), 0);
      if (!reducedMotion) {
        const cycle = gsap.timeline({
          repeat: 3,
          yoyo: true,
          defaults: { ease: 'sine.inOut', duration: 0.45 },
        });
        const b = rig.bones;
        if (b.legL) cycle.to(b.legL.rotation, { z: 0.32 }, 0);
        if (b.legR) cycle.to(b.legR.rotation, { z: -0.32 }, 0);
        if (b.upperArmL) cycle.to(b.upperArmL.rotation, { z: -0.28 }, 0);
        if (b.upperArmR) cycle.to(b.upperArmR.rotation, { z: 0.28 }, 0);
        if (b.hips)
          cycle.to(
            b.hips.position,
            { y: restOf(b.hips).y + 0.03, duration: 0.225, repeat: 1, yoyo: true },
            0,
          );
        tl.add(cycle, 0.3);
        tl.to(rig.root.position, { x: `+=${0.5}`, duration: 3.6, ease: 'none' }, 0.3);
      }
      break;
    }
    case 'speaking':
      tl.to(rig.root.rotation, { z: 0, duration: d(0.3) }, 0);
      legs(0, d(0.3), 0);
      tl.add(
        applyPose(
          rig.bones,
          { head: { rot: 0.08 }, upperArmR: { rot: 0.5 }, lowerArmR: { rot: 0.4 } },
          { duration: d(0.8) },
        ),
        0,
      );
      break;
    case 'collapse':
      tl.add(applyPose(rig.bones, {}, { duration: d(0.4), resetOthers: true }), 0);
      lie(rig, tl, d(0.9), 0.2);
      break;
  }
  return tl;
}
