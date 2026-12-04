// The gothic creature/skeleton suspended in the lab harness (/assets/art/creature-body.png):
// ghosted & dormant while missing organs, lighting up with anatomical drop rings, crackling
// electric-blue sutures, and spark bursts as each donor organ is stitched on.
import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Vector3, type Group, type Mesh, type MeshBasicMaterial } from 'three';
import type { CharacterTraits, DonorAssignment, Organ } from '@djr/shared';
import { GothicSprite } from '@/scenes/art/GothicSprite';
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
  position: [number, number, number];
  scale: number;
  reducedMotion: boolean;
  ref?: Ref<SkeletonHandle>;
}

// Anatomical local coordinates on the 1.55 × 2.95 creature sprite (feet at y = 0).
const ORGAN_POS: Record<Organ, [number, number]> = {
  Brain: [0, 2.72],
  Eyes: [0, 2.58],
  Face: [0, 2.46],
  Voice: [0, 2.26],
  Heart: [0.06, 1.88],
  Arms: [0.46, 1.62],
  Legs: [-0.2, 0.78],
};

const ORGAN_SEAM_LINES: Record<Organ, Array<[[number, number], [number, number]]>> = {
  Brain: [[[-0.14, 2.72], [0.14, 2.72]]],
  Eyes: [[[-0.14, 2.58], [0.14, 2.58]]],
  Face: [[[-0.12, 2.42], [0.12, 2.42]]],
  Voice: [[[-0.15, 2.24], [0.15, 2.24]]],
  Heart: [[[-0.12, 1.72], [0.22, 2.02]]],
  Arms: [
    [[-0.36, 2.02], [-0.48, 1.55]],
    [[0.36, 2.02], [0.48, 1.55]],
  ],
  Legs: [
    [[-0.24, 1.08], [-0.24, 0.56]],
    [[0.24, 1.08], [0.24, 0.56]],
  ],
};

function SnapRing({ active, missing }: { active: boolean; missing: boolean }) {
  const mesh = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const k = active
      ? 1.2 + Math.sin(clock.elapsedTime * 10) * 0.1
      : 0.92 + Math.sin(clock.elapsedTime * 3.5) * 0.06;
    m.scale.setScalar(k);
    (m.material as MeshBasicMaterial).opacity = active ? 0.98 : missing ? 0.42 : 0.15;
  });
  return (
    <mesh ref={mesh} position={[0, 0, 0.08]} renderOrder={500}>
      <ringGeometry args={[0.14, 0.19, 36]} />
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
  const rootRef = useRef<Group>(null);
  const allAttached = missing.size > 0 && [...missing].every((o) => attached.includes(o));
  const progressRatio = missing.size > 0 ? attached.length / missing.size : 1;

  useImperativeHandle(ref, () => ({
    anchorWorld(organ) {
      const root = rootRef.current;
      if (!root) return null;
      const [lx, ly] = ORGAN_POS[organ];
      root.updateWorldMatrix(true, false);
      return root.localToWorld(new Vector3(lx, ly, 0));
    },
  }));

  const missingList = useMemo(() => [...missing], [missing]);

  return (
    <group ref={rootRef} position={[position[0], position[1] - 0.35, position[2]]} scale={scale * 0.78}>
      <GothicSprite
        src="/assets/art/creature-body.png"
        width={1.55}
        height={2.95}
        anchor={[0.5, 0]}
        ghost={
          allAttached
            ? false
            : {
                driftFrequency: traits.vertexDriftFrequency,
                opacity: 0.55 + progressRatio * 0.42,
                tint: '#7ba6b4',
                tintStrength: 0.48 - progressRatio * 0.32,
                rimIntensity: 0.45,
              }
        }
        breathe={allAttached}
        renderOrder={300}
        reducedMotion={reducedMotion}
      />

      {/* Glowing electric sutures for each attached donor organ */}
      {attached.map((organ) =>
        ORGAN_SEAM_LINES[organ].map(([from, to], idx) => (
          <Suture
            key={`s-${organ}-${idx}`}
            from={from}
            to={to}
            state={sutureStates[organ] ?? 'idle'}
            nodes={nodes[organ] ?? 2}
            renderOrder={450}
          />
        )),
      )}

      {/* Interactive anatomical anchor sockets, snap rings, sparks, and floating labels */}
      {missingList.map((organ) => {
        const [x, y] = ORGAN_POS[organ];
        const isAttached = attached.includes(organ);
        const nonce = sparks[organ] ?? 0;
        const isDragged = dragging === organ;
        return (
          <group key={organ} position={[x, y, 0.05]}>
            {isDragged && <SnapRing active={snap} missing={!isAttached} />}
            {nonce > 0 && !reducedMotion && <Sparks position={[0, 0, 0.06]} nonce={nonce} />}
            {labels.includes(organ) && (
              <Html center position={[0.45, 0.14, 0]} style={{ pointerEvents: 'none' }}>
                <span className="organ-float">{organ} Stitched</span>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
