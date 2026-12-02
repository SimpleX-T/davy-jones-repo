import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import type { Group } from 'three';
import { BODY_PARTS, type BodyPart, type BoneName } from '@/lib/sprite-manifest';
import { idleSway } from './poses';
import { PART_SPECS, RIG } from './rig';
import { SpritePart } from './SpritePart';

export type PuppetBones = Record<BoneName, Group>;

export interface PuppetHandle {
  bones: PuppetBones;
}

export interface PuppetProps {
  /**
   * Sprite id per body part (e.g. `{ torso: 'torso/merchant' }`). Unset parts use
   * `<part>/base`. Ids not in the manifest render as placeholders and are logged.
   */
  parts?: Partial<Record<BodyPart, string>>;
  position?: [number, number, number];
  scale?: number;
  /** Mirror horizontally (face left). */
  flip?: boolean;
  idle?: boolean;
  reducedMotion?: boolean;
  ref?: Ref<PuppetHandle>;
}

const CHILDREN: Record<BoneName, BoneName[]> = (() => {
  const map = Object.fromEntries(Object.keys(RIG).map((k) => [k, [] as BoneName[]])) as Record<
    BoneName,
    BoneName[]
  >;
  for (const [name, spec] of Object.entries(RIG) as [BoneName, (typeof RIG)[BoneName]][]) {
    if (spec.parent) map[spec.parent].push(name);
  }
  return map;
})();

const isBodyPart = (b: BoneName): b is BodyPart => (BODY_PARTS as readonly string[]).includes(b);

/**
 * Cut-out puppet on the shared 2D rig. Each bone is a Group at its joint; the body-part sprite
 * hangs from it by its anchor. Bones are exposed through `ref` for GSAP pose timelines.
 */
export function Puppet({
  parts = {},
  position = [0, 0, 0],
  scale = 1,
  flip = false,
  idle = true,
  reducedMotion = false,
  ref,
}: PuppetProps) {
  const bones = useRef<Partial<PuppetBones>>({});

  useImperativeHandle(ref, () => ({ bones: bones.current as PuppetBones }), []);

  useEffect(() => {
    if (!idle) return;
    const tl = idleSway(bones.current as PuppetBones, { reducedMotion });
    return () => {
      tl.kill();
    };
  }, [idle, reducedMotion]);

  const renderBone = (name: BoneName) => {
    const [jx, jy] = RIG[name].joint;
    return (
      <group
        key={name}
        name={name}
        position={[jx, jy, 0]}
        ref={(g) => {
          if (g) {
            bones.current[name] = g;
            g.userData.rest = { x: jx, y: jy, rot: 0 };
          }
        }}
      >
        {isBodyPart(name) && (
          <SpritePart
            id={parts[name] ?? `${name}/base`}
            size={PART_SPECS[name].size}
            anchor={PART_SPECS[name].anchor}
            placeholder={PART_SPECS[name].placeholder}
            renderOrder={PART_SPECS[name].renderOrder}
          />
        )}
        {CHILDREN[name].map(renderBone)}
      </group>
    );
  };

  return (
    <group position={position} scale={[flip ? -scale : scale, scale, scale]}>
      {renderBone('hips')}
    </group>
  );
}
