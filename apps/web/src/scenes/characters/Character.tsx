// 3D Spectral Drowned Voyager (Act II): real sculpted Three.js ghostly mariner
// whose silhouette, headgear, glowing spectral ribcage, tint, Legendary aura, and
// trailing crew echoes are deterministically driven by CharacterTraits.
import { useMemo, useRef, type ReactNode, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, type Group } from 'three';
import type { CharacterTraits } from '@djr/shared';
import type { BodyPart, BoneName } from '@/lib/sprite-manifest';
import type { PuppetHandle } from '@/scenes/puppet/Puppet';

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

const SPECTRAL_TINTS = ['#58e8d2', '#4cc2f0', '#6ef0b4', '#7ab8f0', '#4de4c0'] as const;

type HatKind = 'bicorne' | 'hood' | 'goggles' | 'bandana';

function hatForTraits(traits: CharacterTraits): HatKind {
  if (
    traits.rank === 'Legendary' ||
    traits.rank === 'Admiral' ||
    traits.rank === 'Commodore' ||
    traits.rank === 'Captain'
  ) {
    return 'bicorne';
  }
  if (
    traits.trade === 'ShipsEngineer' ||
    traits.trade === 'Clockmaker' ||
    traits.trade === 'Alchemist' ||
    traits.trade === 'Navigator' ||
    traits.trade === 'Astronomer'
  ) {
    return 'goggles';
  }
  if (traits.cause === 'LoneSailor' || traits.cause === 'NeverLeftPort') return 'hood';
  return parseInt(traits.hash.slice(0, 2), 16) % 2 === 0 ? 'bicorne' : 'bandana';
}

function SpectralMarinerMesh({
  tint,
  opacity,
  emissiveIntensity,
  hat,
  hasHalo,
  reducedMotion,
  phaseOffset = 0,
}: {
  tint: string;
  opacity: number;
  emissiveIntensity: number;
  hat: HatKind;
  hasHalo: boolean;
  reducedMotion: boolean;
  phaseOffset?: number;
}) {
  const leftArmRef = useRef<Group>(null);
  const rightArmRef = useRef<Group>(null);
  const headRef = useRef<Group>(null);
  const haloRef = useRef<Group>(null);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime + phaseOffset;
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = -0.35 + Math.sin(t * 1.1) * 0.14;
      leftArmRef.current.rotation.z = 0.22 + Math.cos(t * 0.85) * 0.08;
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = -0.25 + Math.cos(t * 1.05) * 0.14;
      rightArmRef.current.rotation.z = -0.22 - Math.sin(t * 0.85) * 0.08;
    }
    if (headRef.current) {
      headRef.current.rotation.y = Math.sin(t * 0.6) * 0.15;
      headRef.current.rotation.z = Math.cos(t * 0.75) * 0.06;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = t * 0.35;
    }
  });

  return (
    <group>
      {/* Tattered ghostly sea-shroud tail dissolving into mist at the bottom */}
      <mesh position={[0, 0.52, 0]}>
        <coneGeometry args={[0.42, 1.05, 16, 1, true]} />
        <meshStandardMaterial
          color={tint}
          emissive={tint}
          emissiveIntensity={emissiveIntensity * 0.55}
          transparent
          opacity={opacity * 0.42}
          roughness={0.35}
          side={DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 0.74, 0]}>
        <cylinderGeometry args={[0.22, 0.36, 0.65, 14, 1, true]} />
        <meshStandardMaterial
          color="#133a44"
          emissive={tint}
          emissiveIntensity={emissiveIntensity * 0.5}
          transparent
          opacity={opacity * 0.68}
          roughness={0.4}
          side={DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Main spectral coat torso */}
      <mesh position={[0, 1.32, 0]}>
        <cylinderGeometry args={[0.27, 0.21, 0.62, 16]} />
        <meshStandardMaterial
          color="#183f4c"
          emissive={tint}
          emissiveIntensity={emissiveIntensity * 0.62}
          transparent
          opacity={opacity * 0.82}
          roughness={0.32}
          metalness={0.12}
          depthWrite={false}
        />
      </mesh>

      {/* Glowing inner spectral ribcage & drowned soul core visible inside chest */}
      <mesh position={[0, 1.34, 0.02]}>
        <octahedronGeometry args={[0.13, 1]} />
        <meshStandardMaterial
          color="#e8fffb"
          emissive={tint}
          emissiveIntensity={emissiveIntensity * 1.9}
          transparent
          opacity={opacity * 0.92}
          toneMapped={false}
        />
      </mesh>
      {([-0.08, 0, 0.08] as const).map((ry, i) => (
        <mesh key={i} position={[0, 1.34 + ry, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.16 - Math.abs(ry) * 0.2, 0.012, 6, 18]} />
          <meshStandardMaterial
            color="#c8fff5"
            emissive={tint}
            emissiveIntensity={emissiveIntensity * 1.3}
            transparent
            opacity={opacity * 0.78}
          />
        </mesh>
      ))}

      {/* Spectral tattered mantle / shoulder cloak */}
      <mesh position={[0, 1.56, -0.02]}>
        <cylinderGeometry args={[0.18, 0.36, 0.24, 14, 1, true]} />
        <meshStandardMaterial
          color="#102f3a"
          emissive={tint}
          emissiveIntensity={emissiveIntensity * 0.6}
          transparent
          opacity={opacity * 0.72}
          side={DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Spectral floating arms */}
      <group ref={leftArmRef} position={[-0.31, 1.52, 0]}>
        <mesh position={[0, -0.22, 0]}>
          <capsuleGeometry args={[0.062, 0.34, 8, 12]} />
          <meshStandardMaterial
            color="#1b4652"
            emissive={tint}
            emissiveIntensity={emissiveIntensity * 0.72}
            transparent
            opacity={opacity * 0.78}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, -0.45, 0.04]}>
          <sphereGeometry args={[0.055, 10, 10]} />
          <meshStandardMaterial
            color="#c8fff8"
            emissive={tint}
            emissiveIntensity={emissiveIntensity * 1.3}
            transparent
            opacity={opacity * 0.85}
          />
        </mesh>
      </group>
      <group ref={rightArmRef} position={[0.31, 1.52, 0]}>
        <mesh position={[0, -0.22, 0]}>
          <capsuleGeometry args={[0.062, 0.34, 8, 12]} />
          <meshStandardMaterial
            color="#1b4652"
            emissive={tint}
            emissiveIntensity={emissiveIntensity * 0.72}
            transparent
            opacity={opacity * 0.78}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, -0.45, 0.04]}>
          <sphereGeometry args={[0.055, 10, 10]} />
          <meshStandardMaterial
            color="#c8fff8"
            emissive={tint}
            emissiveIntensity={emissiveIntensity * 1.3}
            transparent
            opacity={opacity * 0.85}
          />
        </mesh>
      </group>

      {/* Spectral head, luminous hollow eyes & rank/trade headgear */}
      <group ref={headRef} position={[0, 1.82, 0.01]}>
        <mesh>
          <sphereGeometry args={[0.175, 18, 18]} />
          <meshStandardMaterial
            color="#265c66"
            emissive={tint}
            emissiveIntensity={emissiveIntensity * 0.85}
            transparent
            opacity={opacity * 0.85}
            roughness={0.28}
          />
        </mesh>
        {/* Glowing spectral eyes */}
        {([-0.06, 0.06] as const).map((ex, i) => (
          <mesh key={i} position={[ex, 0.025, 0.155]}>
            <sphereGeometry args={[0.024, 10, 10]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive={tint}
              emissiveIntensity={2.8}
              toneMapped={false}
            />
          </mesh>
        ))}

        {/* Trade/Rank-specific 3D headgear */}
        {hat === 'bicorne' && (
          <group position={[0, 0.16, 0]} rotation={[-0.08, 0, 0.04]}>
            <mesh>
              <cylinderGeometry args={[0.15, 0.18, 0.15, 14]} />
              <meshStandardMaterial
                color="#0f2c36"
                emissive={tint}
                emissiveIntensity={emissiveIntensity * 0.55}
                transparent
                opacity={opacity * 0.88}
              />
            </mesh>
            <mesh position={[0, 0.04, 0.02]} rotation={[0.1, 0, 0]}>
              <boxGeometry args={[0.56, 0.18, 0.1]} />
              <meshStandardMaterial
                color="#143a44"
                emissive={tint}
                emissiveIntensity={emissiveIntensity * 0.65}
                transparent
                opacity={opacity * 0.84}
              />
            </mesh>
          </group>
        )}
        {hat === 'hood' && (
          <mesh position={[0, 0.04, -0.04]}>
            <sphereGeometry args={[0.215, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.68]} />
            <meshStandardMaterial
              color="#102d36"
              emissive={tint}
              emissiveIntensity={emissiveIntensity * 0.5}
              transparent
              opacity={opacity * 0.78}
              side={DoubleSide}
            />
          </mesh>
        )}
        {hat === 'goggles' && (
          <group position={[0, 0.04, 0.165]}>
            {([-0.062, 0.062] as const).map((gx, i) => (
              <mesh key={i} position={[gx, 0, 0]}>
                <torusGeometry args={[0.036, 0.009, 8, 16]} />
                <meshStandardMaterial
                  color="#c8a248"
                  emissive={tint}
                  emissiveIntensity={emissiveIntensity * 0.9}
                  metalness={0.8}
                  roughness={0.3}
                />
              </mesh>
            ))}
          </group>
        )}
        {hat === 'bandana' && (
          <mesh position={[0, 0.11, 0]}>
            <torusGeometry args={[0.17, 0.028, 8, 20]} />
            <meshStandardMaterial
              color="#1a4e5c"
              emissive={tint}
              emissiveIntensity={emissiveIntensity * 0.8}
              transparent
              opacity={opacity * 0.85}
            />
          </mesh>
        )}
      </group>

      {/* Legendary Rank Rotating Spectral Astrolabe Halo */}
      {hasHalo && (
        <group ref={haloRef} position={[0, 1.65, -0.22]}>
          <mesh>
            <torusGeometry args={[0.72, 0.016, 10, 48]} />
            <meshStandardMaterial
              color="#c8fff5"
              emissive={tint}
              emissiveIntensity={2.0}
              transparent
              opacity={opacity * 0.65}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 4]}>
            <torusGeometry args={[0.58, 0.008, 8, 36]} />
            <meshStandardMaterial
              color="#f2d080"
              emissive="#d6ae54"
              emissiveIntensity={1.4}
              transparent
              opacity={opacity * 0.55}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function Character({
  traits,
  isVoyager = true,
  showCrew = true,
  position = [0, 0, 0],
  rotation = 0,
  scale = 1,
  reducedMotion = false,
}: CharacterProps) {
  const groupRef = useRef<Group>(null);
  const crewRefs = useRef<(Group | null)[]>([]);

  const tint = useMemo(() => {
    const idx = parseInt(traits.hash.slice(-2), 16) % SPECTRAL_TINTS.length;
    return SPECTRAL_TINTS[idx] ?? SPECTRAL_TINTS[0];
  }, [traits.hash]);

  const hat = useMemo(() => hatForTraits(traits), [traits]);
  const crewCount = showCrew ? traits.crewSilhouettes : 0;
  const heightScale = (traits.cause === 'NeverLeftPort' ? 0.94 : 1.12) * scale;

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.position.y =
        position[1] + Math.sin(t * (0.9 + traits.vertexDriftFrequency)) * 0.09;
      groupRef.current.rotation.y = Math.sin(t * 0.45) * 0.14;
      groupRef.current.rotation.z = rotation + Math.sin(t * 0.55) * 0.025;
    }
    crewRefs.current.forEach((g, i) => {
      if (g) {
        g.position.y = (SILHOUETTE_OFFSETS[i]?.[1] ?? 0) + Math.sin(t * 0.7 + i * 1.4) * 0.06;
      }
    });
  });

  return (
    <group ref={groupRef} position={position} rotation-z={rotation} scale={heightScale}>
      {/* Haunting 3D crew shadow echoes hovering behind the drowned voyager */}
      {SILHOUETTE_OFFSETS.slice(0, crewCount).map((off, i) => (
        <group
          key={i}
          ref={(g) => {
            crewRefs.current[i] = g;
          }}
          position={[off[0], off[1], off[2]]}
          scale={0.86}
        >
          <SpectralMarinerMesh
            tint="#2e7a8c"
            opacity={silhouetteOpacity(crewCount)}
            emissiveIntensity={0.45}
            hat={i % 2 === 0 ? 'hood' : 'bandana'}
            hasHalo={false}
            reducedMotion={reducedMotion}
            phaseOffset={i * 1.3}
          />
        </group>
      ))}

      {/* Main 3D spectral drowned voyager */}
      <SpectralMarinerMesh
        tint={tint}
        opacity={isVoyager ? 0.92 : 1}
        emissiveIntensity={isVoyager ? 1.15 : 0.35}
        hat={hat}
        hasHalo={traits.rank === 'Legendary'}
        reducedMotion={reducedMotion}
      />
    </group>
  );
}
