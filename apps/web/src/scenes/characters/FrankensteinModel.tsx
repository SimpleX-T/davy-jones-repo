// Sculpted 3D Frankenstein Creature powered by the rigged realistic human .glb
// (/assets/models/human-male.glb — 65 bones, 63 ARKit facial blendshapes) fused with
// an inner undead skeleton chassis (/assets/models/skeleton-rogue.glb) during Act III
// conjuring, real bone-mounted copper neck bolts & beating bio-heart core, and full
// articulated joint + facial-morph awakening across Acts III, IV, and V.
import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { createPortal, useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  MathUtils,
  type Group,
  type Mesh,
  type PointLight,
} from 'three';
import { ORGANS, type CharacterTraits, type DonorAssignment, type Organ } from '@djr/shared';
import { SILENT_JAW, type JawDriver } from './lip-sync';
import {
  applyFrankensteinStyling,
  cloneRiggedScene,
  setBoneDelta,
  setMorph,
} from './glb-rig';
import { ORGAN_COLOURS } from './organs';

const HUMAN_GLB = '/assets/models/human-male.glb';

export type FrankensteinPose =
  | 'harness'
  | 'dormant'
  | 'convulsing'
  | 'twitching'
  | 'sitting_up'
  | 'standing'
  | 'walking'
  | 'speaking'
  | 'collapse'
  | 'reveal';

export interface FrankensteinModelProps {
  traits?: CharacterTraits | null;
  donors?: Partial<Record<Organ, DonorAssignment>>;
  /** Which of the 7 organs are materialized (defaults to all 7). */
  materializedOrgans?: ReadonlySet<Organ>;
  pose?: FrankensteinPose;
  jaw?: JawDriver;
  /** 0..1 electrical surge level (drives Tesla arcs & neck-bolt discharge). */
  surge?: number;
  reducedMotion?: boolean;
}

const ALL_ORGANS_SET: ReadonlySet<Organ> = new Set(ORGANS);

const SKIN_PATCH_TONES = ['#6d8c78', '#738e6f', '#66828b', '#7b8772', '#64857c'] as const;

function pickPatchTone(seed: string | undefined): string {
  if (!seed) return SKIN_PATCH_TONES[0];
  let acc = 0;
  for (let i = 0; i < seed.length; i++) acc = (acc * 31 + seed.charCodeAt(i)) >>> 0;
  return SKIN_PATCH_TONES[acc % SKIN_PATCH_TONES.length]!;
}

/** Dual brass-and-copper Frankenstein neck electrode bolts mounted directly to the Neck bone. */
function NeckElectrodeBolts({ energized }: { energized: boolean }) {
  const arcRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!arcRef.current || !energized) return;
    const t = clock.elapsedTime;
    arcRef.current.rotation.y = t * 9;
    arcRef.current.rotation.z = Math.sin(t * 24) * 0.4;
    arcRef.current.scale.setScalar(0.9 + Math.sin(t * 36) * 0.14);
  });

  return (
    <group position={[0, 0.04, 0]}>
      {([-0.088, 0.088] as const).map((bx, i) => (
        <group key={i} position={[bx, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <mesh>
            <cylinderGeometry args={[0.014, 0.014, 0.09, 10]} />
            <meshStandardMaterial color="#c89238" roughness={0.26} metalness={0.92} />
          </mesh>
          <mesh position={[0, bx < 0 ? 0.046 : -0.046, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.024, 6]} />
            <meshStandardMaterial
              color={energized ? '#a8f8ff' : '#dfb04e'}
              emissive={energized ? '#00c4ff' : '#4a300e'}
              emissiveIntensity={energized ? 3.2 : 0.35}
              roughness={0.22}
              metalness={0.9}
              toneMapped={!energized}
            />
          </mesh>
        </group>
      ))}
      {energized && (
        <group ref={arcRef}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.17, 0.007, 6, 20]} />
            <meshBasicMaterial
              color="#7ae8ff"
              transparent
              opacity={0.9}
              blending={AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Surgical forehead staples + cranial voltage ring mounted directly to the Head bone. */
function CraniumHardware({
  hasBrain,
  hasFace,
  energized,
}: {
  hasBrain: boolean;
  hasFace: boolean;
  energized: boolean;
}) {
  return (
    <group position={[0, 0.12, 0.095]}>
      {hasFace &&
        ([-0.042, -0.016, 0.01, 0.036] as const).map((sx, i) => (
          <mesh key={i} position={[sx, 0.035 + sx * 0.2, 0.005]} rotation={[0, 0, 0.2]}>
            <boxGeometry args={[0.006, 0.024, 0.008]} />
            <meshStandardMaterial
              color="#cfdbe6"
              emissive={energized ? '#4de4ff' : '#286078'}
              emissiveIntensity={energized ? 1.8 : 0.45}
              metalness={0.9}
              roughness={0.22}
            />
          </mesh>
        ))}
      {hasBrain && energized && (
        <mesh position={[0, 0.08, -0.09]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.135, 0.006, 6, 24]} />
          <meshBasicMaterial
            color={ORGAN_COLOURS.Brain}
            transparent
            opacity={0.85}
            blending={AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}

/** Glowing bio-mechanical heart reactor mounted directly to Spine2 (chest). */
function ChestHeartReactor({
  hasHeart,
  energized,
  alive,
  reducedMotion,
}: {
  hasHeart: boolean;
  energized: boolean;
  alive: boolean;
  reducedMotion: boolean;
}) {
  const coreRef = useRef<Mesh>(null);
  const lightRef = useRef<PointLight>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const rate = energized ? 7.5 : alive ? 3.2 : 1.5;
    const pulse = reducedMotion ? 1 : 1 + Math.pow(Math.max(0, Math.sin(t * rate)), 6) * 0.22;
    if (coreRef.current) coreRef.current.scale.setScalar(pulse);
    if (lightRef.current) {
      lightRef.current.intensity = (energized ? 3.4 : hasHeart ? 1.8 : 0.8) * pulse;
    }
  });

  return (
    <group position={[0.02, 0.08, 0.135]}>
      <mesh>
        <torusGeometry args={[0.056, 0.011, 8, 22]} />
        <meshStandardMaterial color="#c49438" roughness={0.28} metalness={0.9} />
      </mesh>
      {hasHeart ? (
        <mesh ref={coreRef}>
          <icosahedronGeometry args={[0.044, 1]} />
          <meshStandardMaterial
            color="#ff5a7c"
            emissive={energized ? '#4de4ff' : ORGAN_COLOURS.Heart}
            emissiveIntensity={energized ? 3.0 : 1.9}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>
      ) : (
        <mesh>
          <icosahedronGeometry args={[0.04, 0]} />
          <meshBasicMaterial color={ORGAN_COLOURS.Heart} wireframe transparent opacity={0.55} />
        </mesh>
      )}
      <pointLight
        ref={lightRef}
        position={[0, 0, 0.15]}
        color={energized ? '#40ccff' : '#ff5588'}
        intensity={1.8}
        distance={3.5}
      />
    </group>
  );
}

export function FrankensteinModel({
  traits,
  donors = {},
  materializedOrgans = ALL_ORGANS_SET,
  pose = 'reveal',
  jaw = SILENT_JAW,
  surge = 0,
  reducedMotion = false,
}: FrankensteinModelProps) {
  const humanGltf = useGLTF(HUMAN_GLB);

  const rootRef = useRef<Group>(null);
  const humanRig = useMemo(() => cloneRiggedScene(humanGltf.scene), [humanGltf.scene]);

  const energized = surge > 0.1 || pose === 'convulsing' || pose === 'twitching';
  const dormant = pose === 'dormant' || pose === 'collapse';
  const alive =
    pose === 'standing' || pose === 'walking' || pose === 'speaking' || pose === 'reveal';

  const hasBrain = materializedOrgans.has('Brain');
  const hasFace = materializedOrgans.has('Face');
  const hasHeart = materializedOrgans.has('Heart');

  const patchTint = useMemo(
    () => pickPatchTone(donors.Face?.repoId ?? traits?.hash),
    [donors.Face?.repoId, traits?.hash],
  );

  // Re-apply Frankenstein PBR styling & organ holographic masking whenever organs or surge change.
  const organKey = useMemo(() => [...materializedOrgans].sort().join(','), [materializedOrgans]);
  useEffect(() => {
    applyFrankensteinStyling(humanRig, materializedOrgans, {
      energized,
      dormant,
      patchTintHex: patchTint,
    });
  }, [humanRig, materializedOrgans, organKey, energized, dormant, patchTint]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const now = performance.now();
    const open = jaw.value(now);
    const k = reducedMotion ? 1 : Math.min(1, dt * 7);
    const m = reducedMotion ? 0 : 1;

    // ── Root transform (standing upright vs lying sideways across the operating slab) ──
    let rootX = 0;
    let rootY = 0;
    let rootZ = 0;
    let rootRotX = 0;
    let rootRotY = 0;
    let rootRotZ = 0;

    if (pose === 'dormant' || pose === 'collapse') {
      // Classic Frankenstein profile: lying horizontally right on the operating table (head left, feet right)
      rootX = 1.18;
      rootY = -0.04;
      rootZ = 0.15;
      rootRotX = -0.22;
      rootRotY = 0.12;
      rootRotZ = Math.PI / 2;
    } else if (pose === 'convulsing') {
      rootX = 1.18;
      rootY = 0.08 + Math.abs(Math.sin(t * 24)) * 0.08 * m;
      rootZ = 0.15;
      rootRotX = -0.22;
      rootRotY = 0.12;
      rootRotZ = Math.PI / 2 - 0.08;
    } else if (pose === 'twitching') {
      rootX = 1.12;
      rootY = 0.04;
      rootZ = 0.15;
      rootRotX = -0.18;
      rootRotY = 0.12;
      rootRotZ = Math.PI / 2 - 0.14;
    } else if (pose === 'sitting_up') {
      rootX = 0.25;
      rootY = -0.08;
      rootZ = 0.35;
      rootRotX = 0;
      rootRotY = 0.08;
      rootRotZ = 0.28;
    } else if (pose === 'standing') {
      rootX = 0;
      rootY = -0.05;
      rootZ = 0.65;
      rootRotX = 0;
      rootRotY = 0;
      rootRotZ = 0;
    } else if (pose === 'walking') {
      rootX = 0;
      rootY = -0.05 + Math.abs(Math.cos(t * 3.4)) * 0.05 * m;
      rootZ = 0.95;
      rootRotX = 0;
      rootRotY = 0;
      rootRotZ = 0;
    } else if (pose === 'speaking') {
      rootX = 0;
      rootY = -0.02;
      rootZ = 1.1;
      rootRotX = 0;
      rootRotY = 0;
      rootRotZ = 0;
    }

    if (rootRef.current) {
      rootRef.current.position.x = MathUtils.lerp(rootRef.current.position.x, rootX, k);
      rootRef.current.position.y = MathUtils.lerp(rootRef.current.position.y, rootY, k);
      rootRef.current.position.z = MathUtils.lerp(rootRef.current.position.z, rootZ, k);
      rootRef.current.rotation.x = MathUtils.lerp(rootRef.current.rotation.x, rootRotX, k);
      rootRef.current.rotation.y = MathUtils.lerp(rootRef.current.rotation.y, rootRotY, k);
      rootRef.current.rotation.z = MathUtils.lerp(rootRef.current.rotation.z, rootRotZ, k);
    }

    // ── Articulated 65-bone poses (lowering RPM A-pose naturally) ─────────
    const breathe = alive ? Math.sin(t * 1.8) * 0.025 * m : 0;

    if (pose === 'harness') {
      setBoneDelta(humanRig, 'Spine', 0.04, Math.sin(t * 0.5) * 0.04 * m, 0, k);
      setBoneDelta(humanRig, 'Spine1', 0.02, 0, 0, k);
      setBoneDelta(humanRig, 'Head', 0.1, Math.sin(t * 0.45) * 0.08 * m, 0, k);
      setBoneDelta(humanRig, 'LeftArm', 0.36, 0.06, -0.14, k);
      setBoneDelta(humanRig, 'RightArm', 0.36, -0.06, 0.14, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.22, 0, 0.16, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.22, 0, -0.16, k);
      setBoneDelta(humanRig, 'LeftUpLeg', 0, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', 0, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0, 0, 0, k);
    } else if (pose === 'dormant' || pose === 'collapse') {
      setBoneDelta(humanRig, 'Spine', 0, 0, 0, k);
      setBoneDelta(humanRig, 'Spine1', 0, 0, 0, k);
      setBoneDelta(humanRig, 'Head', 0.05, pose === 'collapse' ? 0.28 : 0, 0, k);
      setBoneDelta(humanRig, 'LeftArm', 0.42, 0.05, -0.18, k);
      setBoneDelta(humanRig, 'RightArm', 0.42, -0.05, 0.18, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.12, 0, 0.1, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.12, 0, -0.1, k);
      setBoneDelta(humanRig, 'LeftUpLeg', 0, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', 0, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0, 0, 0, k);
    } else if (pose === 'convulsing') {
      const jolt = Math.sin(t * 26) * m;
      setBoneDelta(humanRig, 'Spine', -0.22 - Math.abs(jolt) * 0.14, jolt * 0.08, 0, k);
      setBoneDelta(humanRig, 'Spine1', -0.18, 0, 0, k);
      setBoneDelta(humanRig, 'Head', -0.28, Math.cos(t * 20) * 0.34 * m, 0, k);
      setBoneDelta(humanRig, 'LeftArm', -0.18 + jolt * 0.25, 0.2, -0.25, k);
      setBoneDelta(humanRig, 'RightArm', -0.18 - jolt * 0.25, -0.2, 0.25, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.65, 0, 0.25, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.65, 0, -0.25, k);
      setBoneDelta(humanRig, 'LeftUpLeg', jolt * 0.14, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', -jolt * 0.14, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0.24, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0.24, 0, 0, k);
    } else if (pose === 'twitching') {
      const twitch = Math.pow(Math.max(0, Math.sin(t * 5.2)), 6) * m;
      setBoneDelta(humanRig, 'Spine', 0.12 + twitch * 0.15, 0, 0, k);
      setBoneDelta(humanRig, 'Spine1', 0.1, 0, 0, k);
      setBoneDelta(humanRig, 'Head', 0.2, 0.35 * Math.sin(t * 2.2) * m, 0, k);
      setBoneDelta(humanRig, 'LeftArm', 0.35, 0.08, -0.18, k);
      setBoneDelta(humanRig, 'RightArm', -0.25 - twitch * 0.55, -0.15, 0.22, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.15, 0, 0.15, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.58 - twitch * 0.3, 0, -0.2, k);
      setBoneDelta(humanRig, 'LeftUpLeg', 0.06, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', -0.04, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0.15, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0.1, 0, 0, k);
    } else if (pose === 'sitting_up') {
      // Genuine waist hinge: torso rises upright while legs remain extended on the slab!
      setBoneDelta(humanRig, 'Spine', 0.68, Math.sin(t * 0.85) * 0.08 * m, 0, k);
      setBoneDelta(humanRig, 'Spine1', 0.52, 0, 0, k);
      setBoneDelta(humanRig, 'Head', 0.18, Math.sin(t * 0.9) * 0.28 * m, 0, k);
      setBoneDelta(humanRig, 'LeftArm', -0.45, 0.12, -0.12, k);
      setBoneDelta(humanRig, 'RightArm', -0.52, -0.12, 0.12, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.42, 0, 0.22, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.52, 0, -0.22, k);
      setBoneDelta(humanRig, 'LeftUpLeg', 0.08, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', 0.08, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0.18, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0.18, 0, 0, k);
    } else if (pose === 'walking') {
      const stride = Math.sin(t * 3.4) * m;
      setBoneDelta(humanRig, 'Spine', 0.08 + breathe, -stride * 0.1, 0, k);
      setBoneDelta(humanRig, 'Spine1', 0.04, 0, 0, k);
      setBoneDelta(humanRig, 'Head', 0.04, stride * 0.08, 0, k);
      setBoneDelta(humanRig, 'LeftArm', 0.35 - stride * 0.45, 0.08, -0.16, k);
      setBoneDelta(humanRig, 'RightArm', 0.35 + stride * 0.45, -0.08, 0.16, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.35, 0, 0.18, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.35, 0, -0.18, k);
      setBoneDelta(humanRig, 'LeftUpLeg', stride * 0.42, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', -stride * 0.42, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', Math.max(0.05, -stride * 0.52), 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', Math.max(0.05, stride * 0.52), 0, 0, k);
    } else if (pose === 'speaking') {
      setBoneDelta(humanRig, 'Spine', 0.05 + breathe, Math.sin(t * 0.6) * 0.06 * m, 0, k);
      setBoneDelta(humanRig, 'Spine1', 0.03, 0, 0, k);
      setBoneDelta(humanRig, 'Head', -0.04 - open * 0.05, Math.sin(t * 0.55) * 0.12 * m, 0, k);
      setBoneDelta(humanRig, 'LeftArm', 0.12, 0.15, -0.14, k);
      setBoneDelta(humanRig, 'RightArm', 0.12, -0.15, 0.14, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.52, 0, 0.25, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.48, 0, -0.25, k);
      setBoneDelta(humanRig, 'LeftUpLeg', -0.03, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', 0.03, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0.04, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0.04, 0, 0, k);
    } else {
      // 'standing' & 'reveal': noble relaxed Frankenstein posture
      setBoneDelta(humanRig, 'Spine', 0.03 + breathe, Math.sin(t * 0.5) * 0.07 * m, 0, k);
      setBoneDelta(humanRig, 'Spine1', breathe * 0.8, 0, 0, k);
      setBoneDelta(
        humanRig,
        'Head',
        -0.02 + Math.sin(t * 0.85) * 0.04 * m,
        Math.sin(t * 0.45) * 0.18 * m,
        0,
        k,
      );
      setBoneDelta(humanRig, 'LeftArm', 0.36, 0.06, -0.16, k);
      setBoneDelta(humanRig, 'RightArm', 0.36, -0.06, 0.16, k);
      setBoneDelta(humanRig, 'LeftForeArm', -0.24, 0, 0.18, k);
      setBoneDelta(humanRig, 'RightForeArm', -0.24, 0, -0.18, k);
      setBoneDelta(humanRig, 'LeftUpLeg', -0.02, 0, 0, k);
      setBoneDelta(humanRig, 'RightUpLeg', 0.02, 0, 0, k);
      setBoneDelta(humanRig, 'LeftLeg', 0.03, 0, 0, k);
      setBoneDelta(humanRig, 'RightLeg', 0.03, 0, 0, k);
    }

    // ── Live 63-Blendshape Facial Expression & Speech Lip-Sync ────────────
    const blinkCycle = Math.sin(t * 0.85);
    const blink = alive && !reducedMotion && blinkCycle > 0.96 ? (blinkCycle - 0.96) / 0.04 : 0;
    const closed = dormant ? 1 : 0;
    const wide = energized ? 0.72 : pose === 'speaking' ? 0.25 : 0;

    setMorph(humanRig, 'eyesClosed', closed);
    setMorph(humanRig, 'eyeBlinkLeft', Math.max(closed, blink));
    setMorph(humanRig, 'eyeBlinkRight', Math.max(closed, blink));
    setMorph(humanRig, 'eyeWideLeft', wide);
    setMorph(humanRig, 'eyeWideRight', wide);
    setMorph(humanRig, 'jawOpen', pose === 'convulsing' ? 0.65 : open * 0.75);
    setMorph(humanRig, 'mouthOpen', pose === 'convulsing' ? 0.75 : open * 0.88);
    setMorph(humanRig, 'mouthSmile', pose === 'reveal' ? 0.12 : 0);
  });

  const neckBone = humanRig.bones.get('Neck');
  const headBone = humanRig.bones.get('Head');
  const spine2Bone = humanRig.bones.get('Spine2');

  // human-male.glb is 1.855m tall → 1.28x gives ~2.37m matching all existing Act III/IV/V framing.
  return (
    <group ref={rootRef}>
      <group scale={1.28}>
        <primitive object={humanRig.root} />
        {neckBone && createPortal(<NeckElectrodeBolts energized={energized} />, neckBone)}
        {headBone &&
          createPortal(
            <CraniumHardware hasBrain={hasBrain} hasFace={hasFace} energized={energized} />,
            headBone,
          )}
        {spine2Bone &&
          createPortal(
            <ChestHeartReactor
              hasHeart={hasHeart}
              energized={energized}
              alive={alive}
              reducedMotion={reducedMotion}
            />,
            spine2Bone,
          )}
      </group>
    </group>
  );
}

useGLTF.preload(HUMAN_GLB);
