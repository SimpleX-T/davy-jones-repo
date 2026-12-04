// Character_Renderer: renders bespoke painterly gothic drowned voyagers (/assets/art/voyager-ghost-*.png)
// with the spectral Fresnel rim-glow shader, deterministic per-repo archetype & tint selection,
// floating drift, and ghostly crew silhouettes behind them.
import { useMemo, useRef, type ReactNode, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { CharacterTraits } from '@djr/shared';
import type { BodyPart, BoneName } from '@/lib/sprite-manifest';
import type { PuppetHandle } from '@/scenes/puppet/Puppet';
import { GothicSprite } from '@/scenes/art/GothicSprite';

export type BodyPartOverridePart = 'head' | 'torso' | 'arm-l' | 'arm-r' | 'leg-l' | 'leg-r' | 'jaw';

export interface BodyPartOverride {
  part: BodyPartOverridePart;
  donorTraits: CharacterTraits;
}

export const OVERRIDE_PARTS: Record<BodyPartOverridePart, BodyPart[]> = {
  head: ['head'],
  jaw: ['jaw'],
  torso: ['torso'],
  'arm-l': ['upperArmL', 'lowerArmL'],
  'arm-r': ['upperArmR', 'lowerArmR'],
  'leg-l': ['legL'],
  'leg-r': ['legR'],
};

export const SILHOUETTE_OFFSETS: [number, number, number][] = [
  [0, 0, -1.2],
  [-0.95, 0.05, -1.0],
  [0.95, 0.05, -1.0],
  [-1.6, -0.05, -0.8],
  [1.6, -0.05, -0.8],
];

export function silhouetteOpacity(count: number): number {
  return count >= 5 ? 0.35 : 0.25;
}

export interface CharacterProps {
  traits: CharacterTraits;
  isVoyager?: boolean;
  bodyPartOverrides?: BodyPartOverride[];
  hidden?: readonly BodyPart[];
  boneChildren?: Partial<Record<BoneName, ReactNode>>;
  lowDetail?: boolean;
  showCrew?: boolean;
  position?: [number, number, number];
  rotation?: number;
  scale?: number;
  idle?: boolean;
  reducedMotion?: boolean;
  renderOrderBase?: number;
  ref?: Ref<PuppetHandle>;
}

const SPECTRAL_TINTS = ['#70c4b8', '#68b4cc', '#78cca8', '#8ab8c8', '#5ec8b4'] as const;

function pickVoyagerArt(traits: CharacterTraits): string {
  const navalCauses = new Set(['HullRot', 'NeverLeftPort', 'TheNavy', 'Mutiny']);
  if (navalCauses.has(traits.cause)) return '/assets/art/voyager-ghost-2.png';
  const bit = parseInt(traits.hash.slice(0, 2), 16) % 2;
  return bit === 0 ? '/assets/art/voyager-ghost-1.png' : '/assets/art/voyager-ghost-2.png';
}

export function Character({
  traits,
  isVoyager = true,
  showCrew = true,
  position = [0, 0, 0],
  rotation = 0,
  scale = 1,
  reducedMotion = false,
  renderOrderBase = 100,
}: CharacterProps) {
  const groupRef = useRef<Group>(null);
  const crewRefs = useRef<(Group | null)[]>([]);

  const artSrc = useMemo(() => pickVoyagerArt(traits), [traits]);
  const tint = useMemo(() => {
    const idx = parseInt(traits.hash.slice(-2), 16) % SPECTRAL_TINTS.length;
    return SPECTRAL_TINTS[idx] ?? SPECTRAL_TINTS[0];
  }, [traits.hash]);

  const crewCount = showCrew ? traits.crewSilhouettes : 0;
  const height = traits.cause === 'NeverLeftPort' ? 2.1 : 2.45;
  const width = height * 0.53 * (traits.cause === 'LoneSailor' ? 0.88 : 1);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.position.y =
        position[1] + Math.sin(t * (0.9 + traits.vertexDriftFrequency)) * 0.08;
      groupRef.current.rotation.z = rotation + Math.sin(t * 0.55) * 0.018;
    }
    crewRefs.current.forEach((g, i) => {
      if (g) {
        g.position.y = (SILHOUETTE_OFFSETS[i]?.[1] ?? 0) + Math.sin(t * 0.7 + i * 1.4) * 0.05;
      }
    });
  });

  return (
    <group ref={groupRef} position={position} rotation-z={rotation} scale={scale}>
      {/* Haunting crew shadow echoes behind the drowned voyager */}
      {SILHOUETTE_OFFSETS.slice(0, crewCount).map((off, i) => (
        <group
          key={i}
          ref={(g) => {
            crewRefs.current[i] = g;
          }}
          position={[off[0], off[1], off[2]]}
        >
          <GothicSprite
            src={i % 2 === 0 ? '/assets/art/voyager-ghost-1.png' : '/assets/art/voyager-ghost-2.png'}
            width={width * 0.92}
            height={height * 0.92}
            flipX={i % 2 === 1}
            ghost={{
              driftFrequency: traits.vertexDriftFrequency,
              opacity: silhouetteOpacity(crewCount),
              darken: 0.92,
              rimIntensity: 0.2,
              tint: '#2a5864',
            }}
            renderOrder={renderOrderBase - 40 - i * 4}
            reducedMotion={reducedMotion}
          />
        </group>
      ))}

      {/* Main spectral drowned voyager */}
      <GothicSprite
        src={artSrc}
        width={width}
        height={height}
        ghost={
          isVoyager
            ? {
                driftFrequency: traits.vertexDriftFrequency,
                opacity: 0.88,
                tint,
                tintStrength: 0.32,
                rimIntensity: 0.65,
              }
            : false
        }
        renderOrder={renderOrderBase}
        reducedMotion={reducedMotion}
      />

      {/* Subtle ghostly aura behind Legendary rank voyagers */}
      {traits.rank === 'Legendary' && (
        <mesh position={[0, height * 0.52, -0.08]} renderOrder={renderOrderBase - 2}>
          <circleGeometry args={[1.35, 40]} />
          <meshBasicMaterial color="#4dffd2" transparent opacity={0.11} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}
