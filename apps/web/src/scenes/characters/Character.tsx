// 3D Spectral Drowned Voyager (Act II): real sculpted, rigged & animated CC0 KayKit
// 3D undead skeletons (/assets/models/skeleton-mage.glb & skeleton-rogue.glb) shaded with
// bioluminescent spectral sea-ghost materials, playing real skeletal Idle / Spellcast clips,
// plus translucent 3D skeleton crew echoes hovering behind in depth.
import { useEffect, useMemo, useRef, type ReactNode, type Ref } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { AnimationMixer, type Group } from 'three';
import type { CharacterTraits } from '@djr/shared';
import type { BodyPart, BoneName } from '@/lib/sprite-manifest';
import type { PuppetHandle } from '@/scenes/puppet/Puppet';
import { applySpectralGhostStyling, cloneRiggedScene } from './glb-rig';

const SKELETON_MAGE_GLB = '/assets/models/skeleton-mage.glb';
const SKELETON_ROGUE_GLB = '/assets/models/skeleton-rogue.glb';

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
  [0, 0, -1.3],
  [-1.05, 0.05, -1.1],
  [1.05, 0.05, -1.1],
  [-1.7, -0.05, -0.9],
  [1.7, -0.05, -0.9],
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

const SPECTRAL_TINTS = ['#58f0d8', '#4cc6f5', '#6ef5b8', '#7cbcff', '#4de8c6'] as const;

function pickSkeletonModel(traits: CharacterTraits): string {
  if (
    traits.rank === 'Legendary' ||
    traits.rank === 'Admiral' ||
    traits.rank === 'Commodore' ||
    traits.rank === 'Captain' ||
    traits.trade === 'Alchemist' ||
    traits.trade === 'Astronomer'
  ) {
    return SKELETON_MAGE_GLB;
  }
  return parseInt(traits.hash.slice(0, 2), 16) % 2 === 0 ? SKELETON_MAGE_GLB : SKELETON_ROGUE_GLB;
}

function SpectralSkeletonUnit({
  url,
  tint,
  opacity,
  emissiveIntensity,
  clipPreference,
  reducedMotion,
  timeOffset = 0,
}: {
  url: string;
  tint: string;
  opacity: number;
  emissiveIntensity: number;
  clipPreference: string[];
  reducedMotion: boolean;
  timeOffset?: number;
}) {
  const gltf = useGLTF(url);

  const rig = useMemo(() => {
    const instance = cloneRiggedScene(gltf.scene);
    applySpectralGhostStyling(instance, tint, opacity, emissiveIntensity);
    return instance;
  }, [gltf.scene, tint, opacity, emissiveIntensity]);

  const mixer = useMemo(() => new AnimationMixer(rig.root), [rig.root]);

  useEffect(() => {
    const clip =
      clipPreference.map((name) => gltf.animations.find((a) => a.name === name)).find(Boolean) ??
      gltf.animations.find((a) => a.name === 'Idle') ??
      gltf.animations[0];
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.reset().play();
    mixer.update(timeOffset);
    return () => {
      action.stop();
      mixer.stopAllAction();
    };
  }, [gltf.animations, mixer, clipPreference, timeOffset]);

  useFrame((_, dt) => {
    if (!reducedMotion) mixer.update(Math.min(dt, 0.05));
  });

  return <primitive object={rig.root} />;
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
  const haloRef = useRef<Group>(null);
  const crewRefs = useRef<(Group | null)[]>([]);

  const modelUrl = useMemo(() => pickSkeletonModel(traits), [traits]);
  const tint = useMemo(() => {
    const idx = parseInt(traits.hash.slice(-2), 16) % SPECTRAL_TINTS.length;
    return SPECTRAL_TINTS[idx] ?? SPECTRAL_TINTS[0];
  }, [traits.hash]);

  const crewCount = showCrew ? traits.crewSilhouettes : 0;
  const heightScale = (traits.cause === 'NeverLeftPort' ? 0.92 : 1.05) * scale;
  const mainClips = useMemo(() => ['Idle_B', 'Idle', 'Unarmed_Idle'], []);
  const crewClips = useMemo(() => ['Idle', 'Unarmed_Idle'], []);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.position.y =
        position[1] + Math.sin(t * (0.9 + traits.vertexDriftFrequency)) * 0.08;
      groupRef.current.rotation.y = Math.sin(t * 0.4) * 0.14;
      groupRef.current.rotation.z = rotation + Math.sin(t * 0.55) * 0.02;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = t * 0.35;
    }
    crewRefs.current.forEach((g, i) => {
      if (g) {
        g.position.y = (SILHOUETTE_OFFSETS[i]?.[1] ?? 0) + Math.sin(t * 0.7 + i * 1.4) * 0.06;
      }
    });
  });

  return (
    <group ref={groupRef} position={position} rotation-z={rotation} scale={heightScale}>
      {/* Haunting 3D skeleton crew echoes hovering behind the drowned voyager */}
      {SILHOUETTE_OFFSETS.slice(0, crewCount).map((off, i) => (
        <group
          key={i}
          ref={(g) => {
            crewRefs.current[i] = g;
          }}
          position={[off[0], off[1], off[2]]}
          scale={0.86}
        >
          <SpectralSkeletonUnit
            url={i % 2 === 0 ? SKELETON_ROGUE_GLB : SKELETON_MAGE_GLB}
            tint="#369cb0"
            opacity={silhouetteOpacity(crewCount)}
            emissiveIntensity={0.55}
            clipPreference={crewClips}
            reducedMotion={reducedMotion}
            timeOffset={i * 0.9}
          />
        </group>
      ))}

      {/* Main sculpted 3D spectral drowned voyager */}
      <SpectralSkeletonUnit
        url={modelUrl}
        tint={tint}
        opacity={isVoyager ? 0.88 : 1}
        emissiveIntensity={isVoyager ? 0.56 : 0.25}
        clipPreference={mainClips}
        reducedMotion={reducedMotion}
      />

      {/* Legendary Rank Rotating Astrolabe Halo */}
      {traits.rank === 'Legendary' && (
        <group ref={haloRef} position={[0, 1.55, -0.25]}>
          <mesh>
            <torusGeometry args={[0.78, 0.015, 10, 48]} />
            <meshStandardMaterial
              color="#c8fff5"
              emissive={tint}
              emissiveIntensity={2.0}
              transparent
              opacity={0.62}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

useGLTF.preload(SKELETON_MAGE_GLB);
useGLTF.preload(SKELETON_ROGUE_GLB);
