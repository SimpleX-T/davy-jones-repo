// Act III 3D Frankenstein Conjuring Harness:
// renders our articulated 3D FrankensteinModel suspended inside a forged-iron Tesla gantry.
// Missing organs appear as ghostly holographic wireframes; dragging or clicking a donor organ
// conjures the solid 3D organ straight onto the creature with crackling sutures and sparks!
import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Vector3, type Group, type Mesh, type MeshBasicMaterial } from 'three';
import { ORGANS, type CharacterTraits, type DonorAssignment, type Organ } from '@djr/shared';
import { FrankensteinModel } from '@/scenes/characters/FrankensteinModel';
import { HarnessFrame3D } from '@/scenes/characters/FrankensteinProps';
import { Sparks } from '@/scenes/characters/Sparks';
import { Suture, type SutureState } from '@/scenes/characters/Suture';

export interface SkeletonHandle {
  anchorWorld(organ: Organ): Vector3 | null;
}

export interface SkeletonHarnessProps {
  traits: CharacterTraits;
  missing: ReadonlySet<Organ>;
  donors: Partial<Record<Organ, DonorAssignment>>;
  attached: readonly Organ[];
  sutureStates: Partial<Record<Organ, SutureState>>;
  nodes: Partial<Record<Organ, number>>;
  dragging: Organ | null;
  snap: boolean;
  sparks: Partial<Record<Organ, number>>;
  labels: readonly Organ[];
  surge?: number;
  position: [number, number, number];
  scale: number;
  reducedMotion: boolean;
  ref?: Ref<SkeletonHandle>;
}

// Anatomical 3D local coordinates matching FrankensteinModel (feet at y = 0, crown at y ≈ 2.48).
const ORGAN_POS: Record<Organ, [number, number]> = {
  Brain: [0, 2.38],
  Eyes: [0, 2.16],
  Face: [0, 2.1],
  Voice: [0, 1.95],
  Heart: [0.05, 1.54],
  Arms: [0.46, 1.48],
  Legs: [-0.18, 0.62],
};

const ORGAN_SEAM_LINES: Record<Organ, Array<[[number, number], [number, number]]>> = {
  Brain: [[[-0.16, 2.32], [0.16, 2.32]]],
  Eyes: [[[-0.14, 2.16], [0.14, 2.16]]],
  Face: [[[-0.14, 2.02], [0.14, 2.02]]],
  Voice: [[[-0.15, 1.92], [0.15, 1.92]]],
  Heart: [[[-0.1, 1.4], [0.2, 1.66]]],
  Arms: [
    [[-0.36, 1.76], [-0.46, 1.38]],
    [[0.36, 1.76], [0.46, 1.38]],
  ],
  Legs: [
    [[-0.18, 0.96], [-0.18, 0.46]],
    [[0.18, 0.96], [0.18, 0.46]],
  ],
};

function SnapRing({ active, missing }: { active: boolean; missing: boolean }) {
  const mesh = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const k = active
      ? 1.24 + Math.sin(clock.elapsedTime * 10) * 0.1
      : 0.94 + Math.sin(clock.elapsedTime * 3.5) * 0.06;
    m.scale.setScalar(k);
    (m.material as MeshBasicMaterial).opacity = active ? 0.98 : missing ? 0.5 : 0.15;
  });
  return (
    <mesh ref={mesh} position={[0, 0, 0.24]} renderOrder={500}>
      <ringGeometry args={[0.15, 0.21, 36]} />
      <meshBasicMaterial
        color={active ? '#4dffd2' : '#00aaff'}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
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
  surge = 0,
  position,
  scale,
  reducedMotion,
  ref,
}: SkeletonHarnessProps) {
  const rootRef = useRef<Group>(null);

  useImperativeHandle(ref, () => ({
    anchorWorld(organ) {
      const root = rootRef.current;
      if (!root) return null;
      const [lx, ly] = ORGAN_POS[organ];
      root.updateWorldMatrix(true, false);
      return root.localToWorld(new Vector3(lx, ly, 0.15));
    },
  }));

  const missingList = useMemo(() => [...missing], [missing]);
  const materializedOrgans = useMemo(() => {
    const set = new Set<Organ>();
    for (const o of ORGANS) {
      if (!missing.has(o) || attached.includes(o)) set.add(o);
    }
    return set;
  }, [missing, attached]);

  return (
    <group
      ref={rootRef}
      position={[position[0], position[1] - 0.35, position[2]]}
      scale={scale * 0.88}
    >
      {/* Key & rim lighting dedicated to sculpting the 3D Frankenstein creature in the lab */}
      <pointLight position={[0, 2.4, 2.4]} color="#d6e8ff" intensity={5.2} distance={10} />
      <pointLight position={[0, 1.5, -1.5]} color="#38b8ff" intensity={3.8} distance={7} />

      <HarnessFrame3D surge={surge} />

      <FrankensteinModel
        traits={traits}
        donors={donors}
        materializedOrgans={materializedOrgans}
        pose="harness"
        surge={surge}
        reducedMotion={reducedMotion}
      />

      {/* Glowing electric sutures for each attached donor organ */}
      {attached.map((organ) =>
        ORGAN_SEAM_LINES[organ].map(([from, to], idx) => (
          <group key={`s-${organ}-${idx}`} position={[0, 0, 0.22]}>
            <Suture
              from={from}
              to={to}
              state={sutureStates[organ] ?? 'idle'}
              nodes={nodes[organ] ?? 2}
              renderOrder={450}
            />
          </group>
        )),
      )}

      {/* Interactive anatomical anchor sockets, snap rings, sparks, and floating labels */}
      {missingList.map((organ) => {
        const [x, y] = ORGAN_POS[organ];
        const isAttached = attached.includes(organ);
        const nonce = sparks[organ] ?? 0;
        const isDragged = dragging === organ;
        return (
          <group key={organ} position={[x, y, 0.12]}>
            {isDragged && <SnapRing active={snap} missing={!isAttached} />}
            {nonce > 0 && !reducedMotion && <Sparks position={[0, 0, 0.16]} nonce={nonce} />}
            {labels.includes(organ) && (
              <Html center position={[0.48, 0.14, 0.15]} style={{ pointerEvents: 'none' }}>
                <span className="organ-float">{organ} Stitched</span>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
