// Articulated 3D Frankenstein Creature built with Three.js / React Three Fiber.
// Conjured organ-by-organ in Act III (Brain, Eyes, Face, Voice, Heart, Arms, Legs),
// animated through real hierarchical joint poses on a 3D operating slab in Act IV,
// and showcased in full 3D orbit on a cathedral pedestal in Act V.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  DoubleSide,
  MathUtils,
  type Group,
  type Mesh,
  type PointLight,
} from 'three';
import { ORGANS, type CharacterTraits, type DonorAssignment, type Organ } from '@djr/shared';
import { SILENT_JAW, type JawDriver } from './lip-sync';
import { ORGAN_COLOURS } from './organs';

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

const PATCHWORK_TONES = [
  '#5d7567',
  '#6a7866',
  '#566a78',
  '#746a5e',
  '#58706e',
  '#666e7a',
  '#707a60',
] as const;

function hashTone(seed: string | undefined, fallbackIdx: number): string {
  if (!seed) return PATCHWORK_TONES[fallbackIdx % PATCHWORK_TONES.length]!;
  let acc = 0;
  for (let i = 0; i < seed.length; i++) acc = (acc * 31 + seed.charCodeAt(i)) >>> 0;
  return PATCHWORK_TONES[acc % PATCHWORK_TONES.length]!;
}

/** Smooth spring-in wrapper so newly conjured 3D organs snap dramatically into place. */
function ConjuredPart({
  present,
  children,
}: {
  present: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<Group>(null);
  const scaleRef = useRef(present ? 1 : 0.01);

  useFrame((_, dt) => {
    const target = present ? 1 : 0.85;
    scaleRef.current = MathUtils.lerp(scaleRef.current, target, Math.min(1, dt * 11));
    if (ref.current) {
      const s = present ? scaleRef.current : 1;
      ref.current.scale.setScalar(s);
    }
  });

  return <group ref={ref}>{children}</group>;
}

/** Glowing 3D surgical staple strip stitched across grafted seams. */
function SurgicalStitches({
  position,
  rotation = [0, 0, 0],
  count = 4,
  spacing = 0.055,
  glow = '#38d2ff',
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  count?: number;
  spacing?: number;
  glow?: string;
}) {
  const half = ((count - 1) * spacing) / 2;
  return (
    <group position={position} rotation={rotation}>
      {Array.from({ length: count }, (_, i) => (
        <mesh key={i} position={[i * spacing - half, 0, 0]}>
          <boxGeometry args={[0.012, 0.048, 0.014]} />
          <meshStandardMaterial
            color="#c8d4e0"
            emissive={glow}
            emissiveIntensity={0.65}
            metalness={0.88}
            roughness={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Crackling 3D electric discharge ring around neck bolts & cranium during surge/convulsing. */
function ElectricArcHalo({ active, radius = 0.28 }: { active: boolean; radius?: number }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current || !active) return;
    const t = clock.elapsedTime;
    ref.current.rotation.y = t * 8.5;
    ref.current.rotation.z = Math.sin(t * 24) * 0.45;
    const pulse = 0.88 + Math.sin(t * 36) * 0.16;
    ref.current.scale.setScalar(pulse);
  });
  if (!active) return null;
  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.012, 6, 18]} />
        <meshBasicMaterial
          color="#6ce4ff"
          transparent
          opacity={0.92}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[Math.PI / 3, 0.5, 0]}>
        <torusGeometry args={[radius * 0.88, 0.008, 6, 14]} />
        <meshBasicMaterial
          color="#d8f8ff"
          transparent
          opacity={0.85}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

interface JointTargets {
  rootY: number;
  rootZ: number;
  rootRotX: number;
  torsoPitch: number;
  torsoYaw: number;
  headPitch: number;
  headYaw: number;
  armLPitch: number;
  armLRoll: number;
  armRPitch: number;
  armRRoll: number;
  forearmLPitch: number;
  forearmRPitch: number;
  legLPitch: number;
  legRPitch: number;
  kneeLPitch: number;
  kneeRPitch: number;
}

function poseTargets(pose: FrankensteinPose, t: number, reduced: boolean): JointTargets {
  const m = reduced ? 0 : 1;
  switch (pose) {
    case 'harness':
      return {
        rootY: 0,
        rootZ: 0,
        rootRotX: 0,
        torsoPitch: 0.04,
        torsoYaw: Math.sin(t * 0.5) * 0.04 * m,
        headPitch: 0.14 + Math.sin(t * 0.8) * 0.03 * m,
        headYaw: Math.sin(t * 0.4) * 0.08 * m,
        armLPitch: 0.06,
        armLRoll: 0.24,
        armRPitch: 0.06,
        armRRoll: -0.24,
        forearmLPitch: -0.22,
        forearmRPitch: -0.22,
        legLPitch: 0,
        legRPitch: 0,
        kneeLPitch: 0.05,
        kneeRPitch: 0.05,
      };
    case 'dormant':
    case 'collapse':
      return {
        rootY: 0.18,
        rootZ: 0,
        rootRotX: -Math.PI / 2,
        torsoPitch: 0,
        torsoYaw: 0,
        headPitch: pose === 'collapse' ? 0.18 : 0.05,
        headYaw: pose === 'collapse' ? 0.28 : 0,
        armLPitch: 0.05,
        armLRoll: 0.16,
        armRPitch: 0.05,
        armRRoll: -0.16,
        forearmLPitch: -0.12,
        forearmRPitch: -0.12,
        legLPitch: 0,
        legRPitch: 0,
        kneeLPitch: 0.04,
        kneeRPitch: 0.04,
      };
    case 'convulsing': {
      const jolt = Math.sin(t * 28) * m;
      const arch = (0.28 + Math.abs(Math.sin(t * 14)) * 0.22) * m;
      return {
        rootY: 0.26 + Math.abs(jolt) * 0.08,
        rootZ: 0,
        rootRotX: -Math.PI / 2,
        torsoPitch: arch,
        torsoYaw: jolt * 0.12,
        headPitch: -0.35 + jolt * 0.2,
        headYaw: Math.cos(t * 22) * 0.35 * m,
        armLPitch: -0.45 + jolt * 0.35,
        armLRoll: 0.45,
        armRPitch: -0.45 - jolt * 0.35,
        armRRoll: -0.45,
        forearmLPitch: -0.75,
        forearmRPitch: -0.75,
        legLPitch: jolt * 0.18,
        legRPitch: -jolt * 0.18,
        kneeLPitch: 0.25,
        kneeRPitch: 0.25,
      };
    }
    case 'twitching': {
      const twitch = Math.pow(Math.max(0, Math.sin(t * 5.2)), 6) * m;
      return {
        rootY: 0.2,
        rootZ: 0,
        rootRotX: -Math.PI / 2,
        torsoPitch: 0.15 + twitch * 0.25,
        torsoYaw: 0,
        headPitch: 0.22,
        headYaw: 0.38 * Math.sin(t * 2.1) * m,
        armLPitch: -0.15,
        armLRoll: 0.2,
        armRPitch: -0.55 - twitch * 0.7,
        armRRoll: -0.25,
        forearmLPitch: -0.2,
        forearmRPitch: -0.65 - twitch * 0.4,
        legLPitch: 0.05,
        legRPitch: -0.05,
        kneeLPitch: 0.15,
        kneeRPitch: 0.1,
      };
    }
    case 'sitting_up':
      return {
        rootY: 0.36,
        rootZ: 0.15,
        rootRotX: -Math.PI / 2,
        torsoPitch: 1.32,
        torsoYaw: Math.sin(t * 0.9) * 0.12 * m,
        headPitch: 0.18 + Math.sin(t * 1.4) * 0.08 * m,
        headYaw: Math.sin(t * 0.85) * 0.32 * m,
        armLPitch: -0.72,
        armLRoll: 0.18,
        armRPitch: -0.82,
        armRRoll: -0.18,
        forearmLPitch: -0.55,
        forearmRPitch: -0.65,
        legLPitch: 0.08,
        legRPitch: 0.08,
        kneeLPitch: 0.22,
        kneeRPitch: 0.22,
      };
    case 'standing':
      return {
        rootY: 0.1,
        rootZ: 0.85,
        rootRotX: 0,
        torsoPitch: 0.05,
        torsoYaw: Math.sin(t * 0.65) * 0.06 * m,
        headPitch: Math.sin(t * 1.1) * 0.04 * m,
        headYaw: Math.sin(t * 0.55) * 0.18 * m,
        armLPitch: -0.1,
        armLRoll: 0.14,
        armRPitch: -0.1,
        armRRoll: -0.14,
        forearmLPitch: -0.25,
        forearmRPitch: -0.25,
        legLPitch: 0,
        legRPitch: 0,
        kneeLPitch: 0.06,
        kneeRPitch: 0.06,
      };
    case 'walking': {
      const stride = Math.sin(t * 3.4) * m;
      const lift = Math.abs(Math.cos(t * 3.4)) * m;
      return {
        rootY: 0.1 + lift * 0.08,
        rootZ: 1.15,
        rootRotX: 0,
        torsoPitch: 0.12,
        torsoYaw: -stride * 0.12,
        headPitch: 0.06,
        headYaw: stride * 0.08,
        armLPitch: -0.32 - stride * 0.48,
        armLRoll: 0.16,
        armRPitch: -0.32 + stride * 0.48,
        armRRoll: -0.16,
        forearmLPitch: -0.45,
        forearmRPitch: -0.45,
        legLPitch: stride * 0.44,
        legRPitch: -stride * 0.44,
        kneeLPitch: Math.max(0.05, -stride * 0.55),
        kneeRPitch: Math.max(0.05, stride * 0.55),
      };
    }
    case 'speaking':
      return {
        rootY: 0.12,
        rootZ: 1.25,
        rootRotX: 0,
        torsoPitch: 0.06,
        torsoYaw: Math.sin(t * 0.7) * 0.08 * m,
        headPitch: -0.04 + Math.sin(t * 1.6) * 0.04 * m,
        headYaw: Math.sin(t * 0.6) * 0.14 * m,
        armLPitch: -0.42,
        armLRoll: 0.24,
        armRPitch: -0.38,
        armRRoll: -0.24,
        forearmLPitch: -0.58,
        forearmRPitch: -0.52,
        legLPitch: -0.04,
        legRPitch: 0.04,
        kneeLPitch: 0.06,
        kneeRPitch: 0.06,
      };
    case 'reveal':
      return {
        rootY: 0,
        rootZ: 0,
        rootRotX: 0,
        torsoPitch: 0.03,
        torsoYaw: Math.sin(t * 0.55) * 0.12 * m,
        headPitch: -0.02 + Math.sin(t * 0.9) * 0.04 * m,
        headYaw: Math.sin(t * 0.48) * 0.22 * m,
        armLPitch: -0.12,
        armLRoll: 0.16,
        armRPitch: -0.16,
        armRRoll: -0.16,
        forearmLPitch: -0.32,
        forearmRPitch: -0.36,
        legLPitch: -0.04,
        legRPitch: 0.04,
        kneeLPitch: 0.04,
        kneeRPitch: 0.04,
      };
  }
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
  const rootRef = useRef<Group>(null);
  const pelvisRef = useRef<Group>(null);
  const torsoRef = useRef<Group>(null);
  const headRef = useRef<Group>(null);
  const jawRef = useRef<Group>(null);
  const armLRef = useRef<Group>(null);
  const armRRef = useRef<Group>(null);
  const forearmLRef = useRef<Group>(null);
  const forearmRRef = useRef<Group>(null);
  const legLRef = useRef<Group>(null);
  const legRRef = useRef<Group>(null);
  const kneeLRef = useRef<Group>(null);
  const kneeRRef = useRef<Group>(null);
  const heartRef = useRef<Mesh>(null);
  const brainRef = useRef<Mesh>(null);
  const chestLightRef = useRef<PointLight>(null);

  const hasBrain = materializedOrgans.has('Brain');
  const hasEyes = materializedOrgans.has('Eyes');
  const hasFace = materializedOrgans.has('Face');
  const hasVoice = materializedOrgans.has('Voice');
  const hasHeart = materializedOrgans.has('Heart');
  const hasArms = materializedOrgans.has('Arms');
  const hasLegs = materializedOrgans.has('Legs');

  // Deterministic patchwork donor palette so each stitched organ visibly belongs to a different repo.
  const palette = useMemo(() => {
    const baseSkin = hashTone(traits?.hash, 0);
    return {
      torso: baseSkin,
      face: hashTone(donors.Face?.repoId, 1),
      armL: hashTone(donors.Arms?.repoId, 2),
      armR: hashTone(donors.Arms?.repoId ? `${donors.Arms.repoId}-r` : undefined, 3),
      legL: hashTone(donors.Legs?.repoId, 4),
      legR: hashTone(donors.Legs?.repoId ? `${donors.Legs.repoId}-r` : undefined, 5),
      brainGlow: ORGAN_COLOURS.Brain,
      heartGlow: ORGAN_COLOURS.Heart,
      eyeGlowL: ORGAN_COLOURS.Eyes,
      eyeGlowR: '#f5b848',
      voiceGlow: ORGAN_COLOURS.Voice,
    };
  }, [traits?.hash, donors]);

  const energized = surge > 0.1 || pose === 'convulsing' || pose === 'twitching';
  const alive =
    pose === 'standing' || pose === 'walking' || pose === 'speaking' || pose === 'reveal';

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const k = reducedMotion ? 1 : Math.min(1, dt * 6.5);
    const target = poseTargets(pose, t, reducedMotion);
    const open = jaw.value(performance.now());

    if (rootRef.current) {
      rootRef.current.position.y = MathUtils.lerp(rootRef.current.position.y, target.rootY, k);
      rootRef.current.position.z = MathUtils.lerp(rootRef.current.position.z, target.rootZ, k);
      rootRef.current.rotation.x = MathUtils.lerp(rootRef.current.rotation.x, target.rootRotX, k);
    }
    if (torsoRef.current) {
      const breathe = alive && !reducedMotion ? Math.sin(t * 1.8) * 0.014 : 0;
      torsoRef.current.rotation.x = MathUtils.lerp(torsoRef.current.rotation.x, target.torsoPitch, k);
      torsoRef.current.rotation.y = MathUtils.lerp(torsoRef.current.rotation.y, target.torsoYaw, k);
      torsoRef.current.scale.set(1 + breathe, 1 + breathe * 0.6, 1 + breathe);
    }
    if (headRef.current) {
      headRef.current.rotation.x = MathUtils.lerp(headRef.current.rotation.x, target.headPitch, k);
      headRef.current.rotation.y = MathUtils.lerp(headRef.current.rotation.y, target.headYaw, k);
    }
    if (jawRef.current) {
      const jawOpen = open * 0.42 + (pose === 'convulsing' ? 0.24 : 0);
      jawRef.current.rotation.x = MathUtils.lerp(jawRef.current.rotation.x, jawOpen, Math.min(1, dt * 18));
    }
    if (armLRef.current) {
      armLRef.current.rotation.x = MathUtils.lerp(armLRef.current.rotation.x, target.armLPitch, k);
      armLRef.current.rotation.z = MathUtils.lerp(armLRef.current.rotation.z, target.armLRoll, k);
    }
    if (armRRef.current) {
      armRRef.current.rotation.x = MathUtils.lerp(armRRef.current.rotation.x, target.armRPitch, k);
      armRRef.current.rotation.z = MathUtils.lerp(armRRef.current.rotation.z, target.armRRoll, k);
    }
    if (forearmLRef.current) {
      forearmLRef.current.rotation.x = MathUtils.lerp(
        forearmLRef.current.rotation.x,
        target.forearmLPitch,
        k,
      );
    }
    if (forearmRRef.current) {
      forearmRRef.current.rotation.x = MathUtils.lerp(
        forearmRRef.current.rotation.x,
        target.forearmRPitch,
        k,
      );
    }
    if (legLRef.current) {
      legLRef.current.rotation.x = MathUtils.lerp(legLRef.current.rotation.x, target.legLPitch, k);
    }
    if (legRRef.current) {
      legRRef.current.rotation.x = MathUtils.lerp(legRRef.current.rotation.x, target.legRPitch, k);
    }
    if (kneeLRef.current) {
      kneeLRef.current.rotation.x = MathUtils.lerp(kneeLRef.current.rotation.x, target.kneeLPitch, k);
    }
    if (kneeRRef.current) {
      kneeRRef.current.rotation.x = MathUtils.lerp(kneeRRef.current.rotation.x, target.kneeRPitch, k);
    }

    // Beating 3D bio-mechanical heart
    if (heartRef.current && hasHeart) {
      const beatRate = energized ? 7.5 : alive ? 3.2 : 1.4;
      const beat = reducedMotion ? 1 : 1 + Math.pow(Math.max(0, Math.sin(t * beatRate)), 6) * 0.22;
      heartRef.current.scale.setScalar(beat);
    }
    // Synaptic brain glow rotation
    if (brainRef.current && hasBrain && !reducedMotion) {
      brainRef.current.rotation.y = t * (energized ? 2.4 : 0.45);
    }
    if (chestLightRef.current) {
      const base = pose === 'dormant' ? 0.6 : energized ? 4.8 : alive ? 2.4 : 1.4;
      chestLightRef.current.intensity =
        base + (reducedMotion ? 0 : Math.sin(t * (energized ? 14 : 3.2)) * 0.55) + open * 1.4;
    }
  });

  return (
    <group ref={rootRef}>
      {/* Hip / Pelvis Origin at y = 1.04 so feet touch y = 0 */}
      <group ref={pelvisRef} position={[0, 1.04, 0]}>
        {/* Forged Iron Pelvis Frame & Heavy Leather Belt */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.48, 0.18, 0.27]} />
          <meshStandardMaterial color="#272b34" roughness={0.62} metalness={0.55} />
        </mesh>
        <mesh position={[0, 0.04, 0.145]}>
          <boxGeometry args={[0.14, 0.11, 0.04]} />
          <meshStandardMaterial color="#c9983c" roughness={0.28} metalness={0.86} />
        </mesh>

        {/* ── ORGAN: LEGS (Left & Right Articulated Stitched Limbs + Platform Boots) ── */}
        {([-0.165, 0.165] as const).map((lx, idx) => {
          const isLeft = idx === 0;
          const legColor = isLeft ? palette.legL : palette.legR;
          return (
            <group key={idx} ref={isLeft ? legLRef : legRRef} position={[lx, -0.06, 0]}>
              <ConjuredPart present={hasLegs}>
                {hasLegs ? (
                  <>
                    {/* Stitched Thigh */}
                    <mesh position={[0, -0.22, 0]}>
                      <cylinderGeometry args={[0.115, 0.095, 0.42, 14]} />
                      <meshStandardMaterial color={legColor} roughness={0.78} metalness={0.08} />
                    </mesh>
                    {/* Bolted Iron Knee Joint */}
                    <mesh position={[0, -0.45, 0.01]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[0.09, 0.09, 0.2, 12]} />
                      <meshStandardMaterial color="#3c4452" roughness={0.4} metalness={0.82} />
                    </mesh>
                    <SurgicalStitches position={[0, -0.38, 0.098]} count={3} spacing={0.04} />

                    {/* Lower Leg & Heavy Steel-Toed Frankenstein Boot */}
                    <group ref={isLeft ? kneeLRef : kneeRRef} position={[0, -0.45, 0]}>
                      <mesh position={[0, -0.22, 0]}>
                        <cylinderGeometry args={[0.092, 0.082, 0.38, 14]} />
                        <meshStandardMaterial color="#262c36" roughness={0.75} metalness={0.18} />
                      </mesh>
                      {/* Riveted Brass Shin Strap */}
                      <mesh position={[0, -0.32, 0]}>
                        <cylinderGeometry args={[0.096, 0.092, 0.07, 14]} />
                        <meshStandardMaterial color="#8d6828" roughness={0.35} metalness={0.82} />
                      </mesh>
                      {/* Massive Platform Frankenstein Boot */}
                      <mesh position={[0, -0.47, 0.065]}>
                        <boxGeometry args={[0.185, 0.16, 0.34]} />
                        <meshStandardMaterial color="#18181f" roughness={0.55} metalness={0.38} />
                      </mesh>
                      {/* Steel Toe Cap */}
                      <mesh position={[0, -0.47, 0.22]}>
                        <boxGeometry args={[0.19, 0.12, 0.06]} />
                        <meshStandardMaterial color="#586475" roughness={0.32} metalness={0.88} />
                      </mesh>
                    </group>
                  </>
                ) : (
                  /* Spectral holographic wireframe legs waiting to be stitched */
                  <group>
                    <mesh position={[0, -0.44, 0]}>
                      <cylinderGeometry args={[0.085, 0.075, 0.86, 10]} />
                      <meshBasicMaterial
                        color={ORGAN_COLOURS.Legs}
                        wireframe
                        transparent
                        opacity={0.42}
                      />
                    </mesh>
                  </group>
                )}
              </ConjuredPart>
            </group>
          );
        })}

        {/* ── UPPER BODY (Torso, Iron Ribcage, Heart Core, Arms & Head) ── */}
        <group ref={torsoRef} position={[0, 0.08, 0]}>
          {/* Exposed Metallic Spine Column */}
          <mesh position={[0, 0.38, -0.14]}>
            <cylinderGeometry args={[0.055, 0.065, 0.72, 10]} />
            <meshStandardMaterial color="#485364" roughness={0.38} metalness={0.85} />
          </mesh>

          {/* Broad Patchwork Frankenstein Chest & Coat */}
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[0.62, 0.68, 0.32]} />
            <meshStandardMaterial color={palette.torso} roughness={0.78} metalness={0.12} />
          </mesh>
          {/* Dark tattered laboratory waistcoat flanks */}
          {([-0.24, 0.24] as const).map((fx, i) => (
            <mesh key={i} position={[fx, 0.36, 0.015]}>
              <boxGeometry args={[0.19, 0.69, 0.34]} />
              <meshStandardMaterial color="#1e222e" roughness={0.82} metalness={0.15} />
            </mesh>
          ))}

          {/* Iron Ribcage Harness Straps + Diagonal Chest Sutures */}
          {([0.18, 0.36, 0.54] as const).map((ry, i) => (
            <mesh key={i} position={[0, ry, 0.165]}>
              <boxGeometry args={[0.64, 0.042, 0.032]} />
              <meshStandardMaterial color="#3b4352" roughness={0.38} metalness={0.84} />
            </mesh>
          ))}
          <SurgicalStitches
            position={[-0.14, 0.48, 0.175]}
            rotation={[0, 0, -0.45]}
            count={4}
            spacing={0.05}
          />
          <SurgicalStitches
            position={[0.16, 0.24, 0.175]}
            rotation={[0, 0, 0.55]}
            count={4}
            spacing={0.05}
          />

          {/* Broad Iron Shoulder Yoke & Twin Brass Tesla Shoulder Conductors */}
          <mesh position={[0, 0.72, 0]}>
            <boxGeometry args={[0.76, 0.12, 0.34]} />
            <meshStandardMaterial color="#2a313f" roughness={0.44} metalness={0.78} />
          </mesh>
          {([-0.32, 0.32] as const).map((sx, i) => (
            <group key={i} position={[sx, 0.82, -0.04]} rotation={[0, 0, sx < 0 ? 0.25 : -0.25]}>
              <mesh>
                <cylinderGeometry args={[0.035, 0.048, 0.16, 10]} />
                <meshStandardMaterial color="#b88430" roughness={0.3} metalness={0.88} />
              </mesh>
              <mesh position={[0, 0.1, 0]}>
                <sphereGeometry args={[0.048, 12, 12]} />
                <meshStandardMaterial
                  color={energized ? '#90f2ff' : '#d6a548'}
                  emissive={energized ? '#00c8ff' : '#4a3210'}
                  emissiveIntensity={energized ? 2.4 : 0.3}
                  metalness={0.85}
                  roughness={0.22}
                />
              </mesh>
            </group>
          ))}

          {/* ── ORGAN: HEART (Recessed Illuminated Bio-Mechanical Heart Core) ── */}
          <group position={[0.05, 0.42, 0.16]}>
            {/* Brass containment bezel */}
            <mesh>
              <torusGeometry args={[0.125, 0.022, 10, 24]} />
              <meshStandardMaterial color="#b88834" roughness={0.3} metalness={0.88} />
            </mesh>
            <ConjuredPart present={hasHeart}>
              {hasHeart ? (
                <group>
                  <mesh ref={heartRef} position={[0, 0, -0.01]}>
                    <icosahedronGeometry args={[0.095, 1]} />
                    <meshStandardMaterial
                      color="#ff4d6d"
                      emissive={palette.heartGlow}
                      emissiveIntensity={energized ? 3.2 : 1.7}
                      roughness={0.22}
                      metalness={0.18}
                      toneMapped={false}
                    />
                  </mesh>
                  {/* Translucent armored chest glass */}
                  <mesh position={[0, 0, 0.02]}>
                    <sphereGeometry args={[0.115, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
                    <meshPhysicalMaterial
                      color="#c8f0ff"
                      transparent
                      opacity={0.28}
                      roughness={0.08}
                      metalness={0.1}
                    />
                  </mesh>
                </group>
              ) : (
                <mesh>
                  <icosahedronGeometry args={[0.09, 0]} />
                  <meshBasicMaterial
                    color={ORGAN_COLOURS.Heart}
                    wireframe
                    transparent
                    opacity={0.5}
                  />
                </mesh>
              )}
            </ConjuredPart>
            <pointLight
              ref={chestLightRef}
              position={[0, 0, 0.25]}
              color={energized ? '#38ccff' : hasHeart ? '#ff5588' : '#38ccff'}
              intensity={2.2}
              distance={5}
            />
          </group>

          {/* ── ORGAN: ARMS (Articulated Mismatched Left & Right Donor Arms) ── */}
          {([-0.44, 0.44] as const).map((ax, idx) => {
            const isLeft = idx === 0;
            const armColor = isLeft ? palette.armL : palette.armR;
            return (
              <group key={idx} ref={isLeft ? armLRef : armRRef} position={[ax, 0.66, 0]}>
                <ConjuredPart present={hasArms}>
                  {hasArms ? (
                    <>
                      {/* Riveted Iron Shoulder Cap */}
                      <mesh>
                        <sphereGeometry args={[0.125, 14, 14]} />
                        <meshStandardMaterial color="#3c4454" roughness={0.38} metalness={0.82} />
                      </mesh>
                      {/* Upper Arm */}
                      <mesh position={[0, -0.2, 0]}>
                        <cylinderGeometry args={[0.095, 0.082, 0.36, 14]} />
                        <meshStandardMaterial color={armColor} roughness={0.76} metalness={0.1} />
                      </mesh>
                      <SurgicalStitches
                        position={[0, -0.18, 0.088]}
                        count={3}
                        spacing={0.04}
                        glow={ORGAN_COLOURS.Arms}
                      />
                      {/* Bolted Brass Elbow */}
                      <mesh position={[0, -0.39, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.075, 0.075, 0.19, 12]} />
                        <meshStandardMaterial color="#b0802e" roughness={0.34} metalness={0.85} />
                      </mesh>

                      {/* Articulated Forearm & Heavy Frankenstein Hand */}
                      <group ref={isLeft ? forearmLRef : forearmRRef} position={[0, -0.39, 0]}>
                        <mesh position={[0, -0.18, 0]}>
                          <cylinderGeometry args={[0.082, 0.072, 0.34, 14]} />
                          <meshStandardMaterial color={armColor} roughness={0.74} />
                        </mesh>
                        {/* Iron Wrist Shackle */}
                        <mesh position={[0, -0.32, 0]}>
                          <cylinderGeometry args={[0.088, 0.088, 0.07, 14]} />
                          <meshStandardMaterial color="#3a4250" roughness={0.35} metalness={0.86} />
                        </mesh>
                        {/* Sculpted Heavy Hand & Knuckles */}
                        <mesh position={[0, -0.42, 0.02]}>
                          <boxGeometry args={[0.115, 0.14, 0.085]} />
                          <meshStandardMaterial color={palette.face} roughness={0.75} />
                        </mesh>
                        {([-0.036, 0, 0.036] as const).map((fx, fi) => (
                          <mesh key={fi} position={[fx, -0.51, 0.035]} rotation={[0.25, 0, 0]}>
                            <capsuleGeometry args={[0.015, 0.055, 6, 8]} />
                            <meshStandardMaterial color={palette.face} roughness={0.78} />
                          </mesh>
                        ))}
                      </group>
                    </>
                  ) : (
                    /* Spectral wireframe arms awaiting graft */
                    <mesh position={[0, -0.38, 0]}>
                      <cylinderGeometry args={[0.075, 0.065, 0.72, 10]} />
                      <meshBasicMaterial
                        color={ORGAN_COLOURS.Arms}
                        wireframe
                        transparent
                        opacity={0.42}
                      />
                    </mesh>
                  )}
                </ConjuredPart>
              </group>
            );
          })}

          {/* ── NECK, ICONIC ELECTRODE BOLTS & FRANKENSTEIN HEAD ── */}
          <group ref={headRef} position={[0, 0.92, 0.02]}>
            {/* Heavy Stitched Neck & Iron Collar */}
            <mesh position={[0, -0.1, 0]}>
              <cylinderGeometry args={[0.105, 0.125, 0.22, 14]} />
              <meshStandardMaterial color={palette.torso} roughness={0.76} />
            </mesh>
            <mesh position={[0, -0.14, 0]}>
              <torusGeometry args={[0.135, 0.026, 8, 20]} />
              <meshStandardMaterial color="#343c4a" roughness={0.38} metalness={0.86} />
            </mesh>

            {/* Iconic Dual Copper-and-Brass Frankenstein Neck Electrode Bolts! */}
            {([-0.19, 0.19] as const).map((bx, i) => (
              <group key={i} position={[bx, -0.09, 0]} rotation={[0, 0, Math.PI / 2]}>
                <mesh>
                  <cylinderGeometry args={[0.026, 0.026, 0.15, 10]} />
                  <meshStandardMaterial color="#c48a34" roughness={0.28} metalness={0.9} />
                </mesh>
                <mesh position={[0, bx < 0 ? 0.075 : -0.075, 0]}>
                  <cylinderGeometry args={[0.048, 0.048, 0.042, 6]} />
                  <meshStandardMaterial
                    color={energized ? '#9cf6ff' : '#d6a446'}
                    emissive={energized ? '#00bfff' : '#4a3010'}
                    emissiveIntensity={energized ? 3.0 : 0.35}
                    roughness={0.22}
                    metalness={0.88}
                    toneMapped={!energized}
                  />
                </mesh>
              </group>
            ))}
            <ElectricArcHalo active={energized} radius={0.31} />

            {/* ── ORGAN: FACE (Flat-Topped Angular Frankenstein Cranium + Brow + Staples) ── */}
            <ConjuredPart present={hasFace}>
              {hasFace ? (
                <group position={[0, 0.11, 0]}>
                  {/* Iconic flat-topped angular Frankenstein head */}
                  <mesh>
                    <boxGeometry args={[0.32, 0.34, 0.3]} />
                    <meshStandardMaterial color={palette.face} roughness={0.74} metalness={0.08} />
                  </mesh>
                  {/* Heavy overhanging Frankenstein brow ridge */}
                  <mesh position={[0, 0.065, 0.148]}>
                    <boxGeometry args={[0.335, 0.07, 0.075]} />
                    <meshStandardMaterial color="#4e6258" roughness={0.72} />
                  </mesh>
                  {/* Cheekbone plates & nose */}
                  <mesh position={[0, -0.02, 0.165]} rotation={[0.18, 0, 0]}>
                    <boxGeometry args={[0.055, 0.09, 0.065]} />
                    <meshStandardMaterial color={palette.face} roughness={0.74} />
                  </mesh>
                  {/* Forehead surgical scar staples */}
                  <SurgicalStitches
                    position={[0.04, 0.12, 0.155]}
                    rotation={[0, 0, 0.22]}
                    count={4}
                    spacing={0.042}
                    glow={ORGAN_COLOURS.Face}
                  />
                  {/* Metallic cranial temple clamps */}
                  {([-0.168, 0.168] as const).map((tx, i) => (
                    <mesh key={i} position={[tx, 0.09, 0.02]}>
                      <boxGeometry args={[0.032, 0.1, 0.14]} />
                      <meshStandardMaterial color="#465060" roughness={0.35} metalness={0.88} />
                    </mesh>
                  ))}
                </group>
              ) : (
                <mesh position={[0, 0.11, 0]}>
                  <boxGeometry args={[0.31, 0.33, 0.29]} />
                  <meshBasicMaterial
                    color={ORGAN_COLOURS.Face}
                    wireframe
                    transparent
                    opacity={0.45}
                  />
                </mesh>
              )}
            </ConjuredPart>

            {/* ── ORGAN: BRAIN (Glass Cranium Dome Housing Glowing Convoluted 3D Brain) ── */}
            <group position={[0, 0.3, 0]}>
              {/* Riveted Brass Skull Rim */}
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.158, 0.02, 8, 22]} />
                <meshStandardMaterial color="#c49438" roughness={0.3} metalness={0.88} />
              </mesh>
              <ConjuredPart present={hasBrain}>
                {hasBrain ? (
                  <group>
                    {/* Glowing sculpted convoluted 3D Brain inside the dome */}
                    <mesh ref={brainRef} position={[0, 0.06, 0]}>
                      <torusKnotGeometry args={[0.072, 0.026, 48, 8, 2, 3]} />
                      <meshStandardMaterial
                        color="#8cf8ff"
                        emissive={palette.brainGlow}
                        emissiveIntensity={energized ? 3.0 : 1.5}
                        roughness={0.25}
                        toneMapped={false}
                      />
                    </mesh>
                    {/* Translucent Victorian Glass Dome */}
                    <mesh position={[0, 0.01, 0]}>
                      <sphereGeometry args={[0.16, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
                      <meshPhysicalMaterial
                        color="#d6f4ff"
                        transparent
                        opacity={0.3}
                        roughness={0.06}
                        metalness={0.08}
                        side={DoubleSide}
                      />
                    </mesh>
                    {/* Crown Lightning Rod Finial */}
                    <mesh position={[0, 0.19, 0]}>
                      <cylinderGeometry args={[0.008, 0.022, 0.11, 8]} />
                      <meshStandardMaterial color="#d8a846" roughness={0.25} metalness={0.92} />
                    </mesh>
                  </group>
                ) : (
                  <mesh position={[0, 0.06, 0]}>
                    <sphereGeometry args={[0.13, 12, 10]} />
                    <meshBasicMaterial
                      color={ORGAN_COLOURS.Brain}
                      wireframe
                      transparent
                      opacity={0.48}
                    />
                  </mesh>
                )}
              </ConjuredPart>
            </group>

            {/* ── ORGAN: EYES (Asymmetric Luminous Gothic Optics) ── */}
            <group position={[0, 0.125, 0.158]}>
              <ConjuredPart present={hasEyes}>
                {hasEyes ? (
                  <>
                    {/* Left electric cyan donor eye + brass monocle socket */}
                    <group position={[-0.072, 0, 0]}>
                      <mesh>
                        <torusGeometry args={[0.036, 0.009, 8, 16]} />
                        <meshStandardMaterial color="#b08232" roughness={0.3} metalness={0.86} />
                      </mesh>
                      <mesh position={[0, 0, -0.005]}>
                        <sphereGeometry args={[0.029, 12, 12]} />
                        <meshStandardMaterial
                          color="#e8ffff"
                          emissive={palette.eyeGlowL}
                          emissiveIntensity={pose === 'dormant' ? 0.3 : energized ? 3.2 : 2.1}
                          toneMapped={false}
                        />
                      </mesh>
                    </group>
                    {/* Right warm amber mismatched donor eye */}
                    <group position={[0.072, 0, 0]}>
                      <mesh>
                        <torusGeometry args={[0.032, 0.008, 8, 16]} />
                        <meshStandardMaterial color="#556072" roughness={0.35} metalness={0.86} />
                      </mesh>
                      <mesh position={[0, 0, -0.005]}>
                        <sphereGeometry args={[0.026, 12, 12]} />
                        <meshStandardMaterial
                          color="#fff6d8"
                          emissive={palette.eyeGlowR}
                          emissiveIntensity={pose === 'dormant' ? 0.25 : energized ? 2.8 : 1.9}
                          toneMapped={false}
                        />
                      </mesh>
                    </group>
                  </>
                ) : (
                  <>
                    {([-0.072, 0.072] as const).map((ex, i) => (
                      <mesh key={i} position={[ex, 0, 0]}>
                        <ringGeometry args={[0.02, 0.035, 16]} />
                        <meshBasicMaterial
                          color={ORGAN_COLOURS.Eyes}
                          transparent
                          opacity={0.65}
                          side={DoubleSide}
                        />
                      </mesh>
                    ))}
                  </>
                )}
              </ConjuredPart>
            </group>

            {/* ── ORGAN: VOICE (Articulated Hinged Lower Jaw + Glowing Copper Vocal Grille) ── */}
            <group ref={jawRef} position={[0, -0.04, 0.04]}>
              <ConjuredPart present={hasVoice}>
                {hasVoice ? (
                  <group>
                    <mesh position={[0, -0.025, 0.07]}>
                      <boxGeometry args={[0.24, 0.085, 0.16]} />
                      <meshStandardMaterial color={palette.face} roughness={0.76} />
                    </mesh>
                    {/* Illuminated brass vocal resonator grille */}
                    <mesh position={[0, -0.02, 0.155]}>
                      <boxGeometry args={[0.14, 0.042, 0.02]} />
                      <meshStandardMaterial
                        color="#d6a84c"
                        emissive={palette.voiceGlow}
                        emissiveIntensity={pose === 'speaking' ? 2.2 : 0.75}
                        metalness={0.78}
                        roughness={0.28}
                      />
                    </mesh>
                  </group>
                ) : (
                  <mesh position={[0, -0.025, 0.08]}>
                    <boxGeometry args={[0.22, 0.075, 0.14]} />
                    <meshBasicMaterial
                      color={ORGAN_COLOURS.Voice}
                      wireframe
                      transparent
                      opacity={0.45}
                    />
                  </mesh>
                )}
              </ConjuredPart>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
