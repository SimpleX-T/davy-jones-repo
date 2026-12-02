import { useEffect, useImperativeHandle, useMemo, useRef, type ReactNode, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { BODY_PARTS, type BodyPart, type BoneName } from '@/lib/sprite-manifest';
import {
  createGhostUniforms,
  tickGhostMaterial,
  type GhostOptions,
  type GhostUniforms,
} from '@/scenes/characters/ghost-material';
import type { LayerSpec, PaperDoll, PartLook } from '@/scenes/characters/paper-doll';
import { idleSway } from './poses';
import { PART_SPECS, RIG } from './rig';
import { SpritePart } from './SpritePart';

export type PuppetBones = Record<BoneName, Group>;

export interface PuppetHandle {
  bones: PuppetBones;
  /** Outer group: lie the puppet down, raise it from the water, etc. */
  root: Group;
  /** Shared shader uniforms (ghost / creature / silhouette looks); null for `lit`. */
  uniforms: GhostUniforms | null;
}

/**
 * - `lit`: standard lit materials (the captain, living characters).
 * - `ghost`: the sprite ghost shader (voyagers, donors).
 * - `silhouette`: dark ghost cut-out (crew silhouettes).
 * - `creature`: the ghost shader at full opacity with a cold tint that Act IV warms up.
 */
export type PuppetLook = 'lit' | 'ghost' | 'silhouette' | 'creature';

export interface PuppetProps {
  doll: PaperDoll;
  look?: PuppetLook;
  /** Ghost uniforms (drift frequency from CharacterTraits.vertexDriftFrequency). */
  ghost?: Partial<GhostOptions>;
  /** Parts not drawn (absent organs). Child bones still render. */
  hidden?: readonly BodyPart[];
  /** Per-part look overrides: donor limbs swapped onto the skeleton. */
  overrides?: Partial<Record<BodyPart, PartLook>>;
  /** Extra layers (organ grafts). */
  extraLayers?: readonly [BodyPart, LayerSpec][];
  /** Nodes mounted inside a bone (sutures, snap rings, anchors) so they follow its pose. */
  boneChildren?: Partial<Record<BoneName, ReactNode>>;
  position?: [number, number, number];
  rotation?: number;
  scale?: number;
  /** Mirror horizontally (face left). */
  flip?: boolean;
  idle?: boolean;
  reducedMotion?: boolean;
  /** Offset added to every renderOrder so puppets at the same depth don't interleave. */
  renderOrderBase?: number;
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

function uniformsFor(
  look: PuppetLook,
  ghost: Partial<GhostOptions>,
  reducedMotion: boolean,
): GhostUniforms | null {
  const driftFrequency = ghost.driftFrequency ?? 0.5;
  switch (look) {
    case 'lit':
      return null;
    case 'ghost':
      return createGhostUniforms({ driftFrequency, reducedMotion, ...ghost });
    case 'silhouette':
      return createGhostUniforms({
        driftFrequency,
        reducedMotion,
        opacity: 0.25,
        darken: 1,
        rimIntensity: 0.12,
        ...ghost,
      });
    case 'creature':
      return createGhostUniforms({
        driftFrequency,
        reducedMotion: true,
        opacity: 1,
        tint: '#808878',
        tintStrength: 0.6,
        rimIntensity: 0,
        ...ghost,
      });
  }
}

/**
 * Cut-out puppet on the shared 2D rig. Each bone is a Group at its joint; the body-part sprite
 * and its paper-doll layers hang from it by their anchors. Bones are exposed through `ref` for
 * GSAP pose timelines.
 */
export function Puppet({
  doll,
  look = 'lit',
  ghost = {},
  hidden = [],
  overrides = {},
  extraLayers = [],
  boneChildren = {},
  position = [0, 0, 0],
  rotation = 0,
  scale = 1,
  flip = false,
  idle = true,
  reducedMotion = false,
  renderOrderBase = 0,
  ref,
}: PuppetProps) {
  const bones = useRef<Partial<PuppetBones>>({});
  const root = useRef<Group>(null);
  const ghostKey = JSON.stringify(ghost);
  const uniforms = useMemo(
    () => uniformsFor(look, ghost, reducedMotion),
    // keyed on the serialised ghost options, not the object identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [look, ghostKey, reducedMotion],
  );

  useImperativeHandle(
    ref,
    () => ({ bones: bones.current as PuppetBones, root: root.current!, uniforms }),
    [uniforms],
  );

  useEffect(() => {
    if (!idle) return;
    const tl = idleSway(bones.current as PuppetBones, { reducedMotion });
    return () => {
      tl.kill();
    };
  }, [idle, reducedMotion]);

  useFrame((_, dt) => {
    if (uniforms) tickGhostMaterial(uniforms, dt);
  });

  const extras = useMemo(() => {
    const m = new Map<BodyPart, LayerSpec[]>();
    for (const [bone, spec] of extraLayers) m.set(bone, [...(m.get(bone) ?? []), spec]);
    return m;
  }, [extraLayers]);

  const hiddenSet = useMemo(() => new Set(hidden), [hidden]);
  const lit = look === 'lit';

  const renderPart = (part: BodyPart) => {
    const lookFor = overrides[part] ?? doll.parts[part];
    const spec = PART_SPECS[part];
    const base = renderOrderBase + spec.renderOrder * 12;
    const layers = [...lookFor.layers, ...(extras.get(part) ?? [])];
    return (
      <>
        <SpritePart
          id={lookFor.base}
          size={spec.size}
          anchor={spec.anchor}
          placeholder={{ shape: spec.placeholder.shape, color: lookFor.color }}
          renderOrder={base}
          lit={lit}
          ghost={uniforms ?? undefined}
        />
        {layers.map((l, i) => (
          <group key={`${l.id}:${i}`} position={[l.offset[0], l.offset[1], 0]}>
            <SpritePart
              id={l.id}
              size={l.size}
              anchor={{ x: 0.5, y: 0.5 }}
              placeholder={l.placeholder}
              renderOrder={l.behind ? base - 1 - i * 0.01 : base + 1 + i * 0.01}
              lit={lit}
              opacity={l.opacity ?? 1}
              rotation={l.rotation ?? 0}
              ghost={uniforms ?? undefined}
            />
          </group>
        ))}
      </>
    );
  };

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
            g.userData.rest ??= { x: jx, y: jy, rot: 0 };
          }
        }}
      >
        {isBodyPart(name) && !hiddenSet.has(name) && renderPart(name)}
        {boneChildren[name]}
        {CHILDREN[name].map(renderBone)}
      </group>
    );
  };

  const s = scale * doll.scale;
  return (
    <group
      ref={root}
      position={position}
      rotation-z={rotation}
      scale={[(flip ? -s : s) * doll.widthScale, s, s]}
    >
      {renderBone('hips')}
      {doll.aura && (
        <mesh position={[0, 1.1, -0.02]} renderOrder={renderOrderBase - 1}>
          <circleGeometry args={[1.05, 40]} />
          <meshBasicMaterial color="#4dffd2" transparent opacity={0.08} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}
