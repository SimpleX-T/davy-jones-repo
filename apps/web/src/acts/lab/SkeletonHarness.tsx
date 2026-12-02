// The skeleton on the harness (lab Req 2): the voyager's puppet with absent organs hidden,
// donor limbs swapped in / grafts sewn on as they attach, sutures at every join, a snap ring at
// the dragged organ's anchor, sparks on attach and a floating organ label on organ_attached.
import { Fragment, useImperativeHandle, useMemo, useRef, type ReactNode, type Ref } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Vector3, type Mesh, type MeshBasicMaterial } from 'three';
import type { CharacterTraits, DonorAssignment, Organ } from '@djr/shared';
import type { BoneName } from '@/lib/sprite-manifest';
import { composeCreature } from '@/scenes/characters/creature';
import { ORGAN_ANCHOR, ORGAN_SEAMS } from '@/scenes/characters/organs';
import { buildPaperDoll, type PaperDoll } from '@/scenes/characters/paper-doll';
import { Sparks } from '@/scenes/characters/Sparks';
import { Suture, type SutureState } from '@/scenes/characters/Suture';
import { Puppet, type PuppetHandle } from '@/scenes/puppet/Puppet';

export interface SkeletonHandle {
  /** World position of an organ's attachment point. */
  anchorWorld(organ: Organ): Vector3 | null;
}

export interface SkeletonHarnessProps {
  traits: CharacterTraits;
  missing: ReadonlySet<Organ>;
  donors: Partial<Record<Organ, DonorAssignment>>;
  attached: readonly Organ[];
  /** Suture states from the stitch stream; attached organs default to dark thread. */
  sutureStates: Partial<Record<Organ, SutureState>>;
  nodes: Partial<Record<Organ, number>>;
  /** Organ being dragged (snap ring) and whether the proxy is within the snap radius. */
  dragging: Organ | null;
  snap: boolean;
  /** Increment per organ to fire a spark burst there. */
  sparks: Partial<Record<Organ, number>>;
  /** Floating organ labels (organ_attached), removed by the caller after 1.5 s. */
  labels: readonly Organ[];
  position: [number, number, number];
  scale: number;
  reducedMotion: boolean;
  ref?: Ref<SkeletonHandle>;
}

function SnapRing({ active }: { active: boolean }) {
  const mesh = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const k = active ? 1.15 + Math.sin(clock.elapsedTime * 10) * 0.08 : 1;
    m.scale.setScalar(k);
    (m.material as MeshBasicMaterial).opacity = active ? 0.95 : 0.45;
  });
  return (
    <mesh ref={mesh} position={[0, 0, 0.03]} renderOrder={500}>
      <ringGeometry args={[0.13, 0.17, 40]} />
      <meshBasicMaterial color="#00aaff" transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

export function SkeletonHarness({
  traits,
  missing,
  donors,
  attached,
  sutureStates,
  nodes,
  dragging,
  snap,
  sparks,
  labels,
  position,
  scale,
  reducedMotion,
  ref,
}: SkeletonHarnessProps) {
  const puppet = useRef<PuppetHandle>(null);
  const doll = useMemo(() => buildPaperDoll(traits), [traits]);
  const attachedKey = attached.join(',');
  const donorDolls = useMemo(() => {
    const m = new Map<Organ, PaperDoll>();
    for (const organ of attached) {
      const d = donors[organ];
      if (d) m.set(organ, buildPaperDoll(d.characterTraits));
    }
    return m;
    // keyed on the attached list's contents
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachedKey, donors]);
  const composition = useMemo(() => composeCreature(missing, donorDolls), [missing, donorDolls]);
  const allAttached = missing.size > 0 && [...missing].every((o) => attached.includes(o));

  useImperativeHandle(ref, () => ({
    anchorWorld(organ) {
      const a = ORGAN_ANCHOR[organ];
      const bone = puppet.current?.bones[a.bone];
      if (!bone) return null;
      bone.updateWorldMatrix(true, false);
      return bone.localToWorld(new Vector3(a.offset[0], a.offset[1], 0));
    },
  }));

  // Everything mounted inside bones so it follows the pose.
  const boneChildren = useMemo(() => {
    const byBone: Partial<Record<BoneName, ReactNode[]>> = {};
    const push = (bone: BoneName, node: ReactNode) => (byBone[bone] ??= []).push(node);
    for (const organ of attached) {
      const state = sutureStates[organ] ?? 'idle';
      ORGAN_SEAMS[organ].forEach((seam, i) =>
        push(
          seam.bone,
          <Suture
            key={`s-${organ}-${i}`}
            from={seam.from}
            to={seam.to}
            state={state}
            nodes={nodes[organ] ?? 1}
            renderOrder={450}
          />,
        ),
      );
    }
    for (const organ of [...missing]) {
      const a = ORGAN_ANCHOR[organ];
      const nonce = sparks[organ] ?? 0;
      push(
        a.bone,
        <group key={`a-${organ}`} position={[a.offset[0], a.offset[1], 0]}>
          {dragging === organ && <SnapRing active={snap} />}
          {nonce > 0 && !reducedMotion && <Sparks position={[0, 0, 0.05]} nonce={nonce} />}
          {labels.includes(organ) && (
            <Html center position={[0.35, 0.12, 0]} style={{ pointerEvents: 'none' }}>
              <span className="organ-float">{organ}</span>
            </Html>
          )}
        </group>,
      );
    }
    const out: Partial<Record<BoneName, ReactNode>> = {};
    for (const [bone, list] of Object.entries(byBone) as [BoneName, ReactNode[]][]) {
      out[bone] = <Fragment key={bone}>{list}</Fragment>;
    }
    return out;
  }, [attached, sutureStates, nodes, missing, dragging, snap, sparks, labels, reducedMotion]);

  return (
    <Puppet
      ref={puppet}
      doll={doll}
      look={allAttached ? 'creature' : 'ghost'}
      ghost={{ driftFrequency: traits.vertexDriftFrequency }}
      hidden={composition.hidden}
      overrides={composition.overrides}
      extraLayers={composition.extraLayers}
      boneChildren={boneChildren}
      position={position}
      scale={scale}
      reducedMotion={reducedMotion}
      renderOrderBase={300}
    />
  );
}
