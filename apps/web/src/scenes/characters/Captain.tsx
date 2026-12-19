// Articulated 3D Pirate Captain built with Three.js / React Three Fiber:
// sculpted tricorn hat with crimson feather, bearded head with live lip-synced 3D jaw,
// eyepatch, weathered navy greatcoat with brass buttons & golden epaulets, articulated arms,
// cutlass hilt, sea boots, and a swinging 3D brass-and-glass storm lantern with real flame light.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import { DoubleSide, type Group, type Mesh, type Object3D, type PointLight } from 'three';
import { MAX_JAW_DROP, MAX_JAW_ROT, SILENT_JAW, type JawDriver } from './lip-sync';
import type { Gesture } from '@/scenes/puppet/poses';

export interface CaptainProps {
  position?: [number, number, number];
  scale?: number;
  flip?: boolean;
  /** Jaw openness source (analyser or text-timed). */
  jaw?: JawDriver;
  /** Change `nonce` to replay the gesture. */
  gesture?: { name: Gesture; nonce: number } | null;
  reducedMotion?: boolean;
}

/** Kept exported for Puppet/Creature compatibility. */
export function applyJaw(j: Object3D, open: number): void {
  const rest = j.userData.rest as { y: number; rot: number } | undefined;
  if (!rest) return;
  j.position.y = rest.y - open * MAX_JAW_DROP;
  j.rotation.z = rest.rot + open * MAX_JAW_ROT * 0.2;
}

export function Captain({
  position = [0, 0, 0],
  scale = 1,
  flip = false,
  jaw = SILENT_JAW,
  gesture,
  reducedMotion = false,
}: CaptainProps) {
  const rootRef = useRef<Group>(null);
  const torsoRef = useRef<Group>(null);
  const headRef = useRef<Group>(null);
  const jawRef = useRef<Group>(null);
  const rightArmRef = useRef<Group>(null);
  const leftArmRef = useRef<Group>(null);
  const lanternSwingRef = useRef<Group>(null);
  const flameRef = useRef<Mesh>(null);
  const lanternLightRef = useRef<PointLight>(null);

  const buttons = useMemo(
    () => [
      [-0.1, 1.38, 0.2],
      [0.1, 1.38, 0.2],
      [-0.095, 1.23, 0.205],
      [0.095, 1.23, 0.205],
      [-0.09, 1.08, 0.2],
      [0.09, 1.08, 0.2],
    ] as const,
    [],
  );

  // Expressive 3D pointing / shrugging arm & torso gestures.
  useEffect(() => {
    const rArm = rightArmRef.current;
    const lArm = leftArmRef.current;
    const torso = torsoRef.current;
    if (!gesture || reducedMotion) return;
    const tl = gsap.timeline();
    if (gesture.name === 'point' && lArm && torso) {
      tl.to(lArm.rotation, { x: -1.15, z: 0.28, duration: 0.35, ease: 'power2.out' })
        .to(torso.rotation, { y: flip ? -0.18 : 0.18, duration: 0.35, ease: 'power2.out' }, 0)
        .to(lArm.rotation, { x: 0.08, z: 0.14, duration: 0.75, ease: 'power1.inOut' }, 0.9)
        .to(torso.rotation, { y: 0, duration: 0.75, ease: 'power1.inOut' }, 0.9);
    } else if (gesture.name === 'shrug' && rArm && lArm) {
      tl.to(lArm.rotation, { z: 0.55, x: -0.35, duration: 0.28, yoyo: true, repeat: 1 })
        .to(rArm.rotation, { z: -0.45, duration: 0.28, yoyo: true, repeat: 1 }, 0);
    }
    return () => {
      tl.kill();
    };
  }, [gesture, flip, reducedMotion]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const open = jaw.value(performance.now());

    if (rootRef.current && !reducedMotion) {
      // Gentle ship-deck sway and subtle breathing rise.
      rootRef.current.rotation.z = Math.sin(t * 0.85) * 0.022;
      rootRef.current.rotation.y = (flip ? -0.24 : 0.24) + Math.sin(t * 0.45) * 0.08;
    }

    if (torsoRef.current && !reducedMotion) {
      torsoRef.current.position.y = Math.sin(t * 1.45) * 0.015;
    }

    if (headRef.current && !reducedMotion) {
      headRef.current.rotation.y = Math.sin(t * 0.65) * 0.12 + open * 0.08 * Math.sin(t * 3.1);
      headRef.current.rotation.x = Math.sin(t * 1.1) * 0.03 - open * 0.06;
    }

    // Live 3D jaw hinge synced to Captain's voice!
    if (jawRef.current) {
      jawRef.current.rotation.x = open * 0.38;
      jawRef.current.position.y = -0.075 - open * 0.022;
    }

    // Swinging brass storm lantern pendulum + flickering flame.
    if (lanternSwingRef.current && !reducedMotion) {
      lanternSwingRef.current.rotation.z = Math.sin(t * 1.9) * 0.12;
      lanternSwingRef.current.rotation.x = Math.cos(t * 1.35) * 0.06;
    }
    if (flameRef.current) {
      const flick = reducedMotion ? 1 : 0.92 + Math.sin(t * 11) * 0.12 + Math.cos(t * 17) * 0.08;
      flameRef.current.scale.set(0.95, flick * 1.15, 0.95);
    }
    if (lanternLightRef.current) {
      lanternLightRef.current.intensity = reducedMotion
        ? 4.6
        : 4.6 + Math.sin(t * 5.2) * 0.6 + Math.sin(t * 11.4) * 0.25;
    }
  });

  // Total height ≈ 2.15 units (feet at y = 0, top of tricorn feather at y ≈ 2.18).
  return (
    <group
      ref={rootRef}
      position={position}
      scale={[flip ? -scale : scale, scale, scale]}
      rotation={[0, flip ? -0.24 : 0.24, 0]}
    >
      {/* ── Sea Boots & Legs ─────────────────────────────────────────────── */}
      {([-0.14, 0.14] as const).map((lx, idx) => (
        <group key={idx} position={[lx, 0, 0]}>
          {/* Leather sea boot foot */}
          <mesh position={[0, 0.08, 0.06]}>
            <boxGeometry args={[0.15, 0.14, 0.28]} />
            <meshStandardMaterial color="#1a120d" roughness={0.78} metalness={0.12} />
          </mesh>
          {/* Boot shaft */}
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.092, 0.08, 0.44, 14]} />
            <meshStandardMaterial color="#211610" roughness={0.72} metalness={0.12} />
          </mesh>
          {/* Flared pirate boot cuff with brass buckle */}
          <mesh position={[0, 0.54, 0]}>
            <cylinderGeometry args={[0.115, 0.095, 0.11, 14]} />
            <meshStandardMaterial color="#2d1e15" roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.54, 0.105]}>
            <boxGeometry args={[0.06, 0.05, 0.02]} />
            <meshStandardMaterial color="#d8a842" roughness={0.3} metalness={0.85} />
          </mesh>
          {/* Breeches / thighs */}
          <mesh position={[0, 0.73, 0]}>
            <cylinderGeometry args={[0.105, 0.092, 0.32, 14]} />
            <meshStandardMaterial color="#1c2331" roughness={0.85} />
          </mesh>
        </group>
      ))}

      {/* ── Upper Body & Greatcoat ───────────────────────────────────────── */}
      <group ref={torsoRef}>
        {/* Flared lower greatcoat skirt */}
        <mesh position={[0, 0.72, -0.02]}>
          <cylinderGeometry args={[0.24, 0.39, 0.58, 18, 1, true]} />
          <meshStandardMaterial color="#121e33" roughness={0.82} side={DoubleSide} />
        </mesh>
        {/* Inner crimson coat lining peek */}
        <mesh position={[0, 0.72, -0.02]}>
          <cylinderGeometry args={[0.23, 0.37, 0.56, 16, 1, true]} />
          <meshStandardMaterial color="#4e1620" roughness={0.88} side={DoubleSide} />
        </mesh>

        {/* Main tailored greatcoat torso */}
        <mesh position={[0, 1.24, 0]}>
          <cylinderGeometry args={[0.29, 0.22, 0.62, 18]} />
          <meshStandardMaterial color="#15243d" roughness={0.78} metalness={0.08} />
        </mesh>

        {/* Crimson waistcoat front panel */}
        <mesh position={[0, 1.24, 0.135]}>
          <boxGeometry args={[0.2, 0.52, 0.13]} />
          <meshStandardMaterial color="#5c1722" roughness={0.74} />
        </mesh>

        {/* Crisp cream cravat at throat */}
        <mesh position={[0, 1.5, 0.15]}>
          <coneGeometry args={[0.085, 0.18, 10]} />
          <meshStandardMaterial color="#e6dcc6" roughness={0.9} />
        </mesh>

        {/* High gothic upturned collar */}
        <mesh position={[0, 1.56, -0.03]}>
          <cylinderGeometry args={[0.2, 0.17, 0.15, 16, 1, true, Math.PI * 0.2, Math.PI * 1.6]} />
          <meshStandardMaterial color="#111d32" roughness={0.8} side={DoubleSide} />
        </mesh>

        {/* Gold coat trim & double-breasted brass buttons */}
        {buttons.map(([bx, by, bz], i) => (
          <mesh key={i} position={[bx, by, bz]}>
            <sphereGeometry args={[0.022, 10, 10]} />
            <meshStandardMaterial color="#e0b248" roughness={0.28} metalness={0.88} />
          </mesh>
        ))}

        {/* Gold braided shoulder epaulets */}
        {([-0.3, 0.3] as const).map((ex, i) => (
          <group key={i} position={[ex, 1.52, 0]} rotation={[0, 0, ex < 0 ? 0.22 : -0.22]}>
            <mesh>
              <boxGeometry args={[0.17, 0.045, 0.15]} />
              <meshStandardMaterial color="#d8a840" roughness={0.32} metalness={0.82} />
            </mesh>
            <mesh position={[ex < 0 ? -0.075 : 0.075, -0.035, 0]}>
              <cylinderGeometry args={[0.04, 0.055, 0.06, 10]} />
              <meshStandardMaterial color="#e8c05a" roughness={0.35} metalness={0.8} />
            </mesh>
          </group>
        ))}

        {/* Heavy leather captain's belt & ornate brass buckle + sash */}
        <mesh position={[0, 0.96, 0]}>
          <cylinderGeometry args={[0.235, 0.24, 0.11, 18]} />
          <meshStandardMaterial color="#2a1a10" roughness={0.68} />
        </mesh>
        <mesh position={[0, 0.96, 0.235]}>
          <boxGeometry args={[0.11, 0.1, 0.03]} />
          <meshStandardMaterial color="#e6b84c" roughness={0.24} metalness={0.9} />
        </mesh>

        {/* Cutlass hilt tucked at left hip */}
        <group position={[-0.27, 0.92, 0.05]} rotation={[0.45, 0.15, 0.4]}>
          <mesh position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.022, 0.016, 0.45, 10]} />
            <meshStandardMaterial color="#1d1816" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <torusGeometry args={[0.065, 0.014, 8, 16, Math.PI]} />
            <meshStandardMaterial color="#e0b048" roughness={0.26} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.02, 0.022, 0.12, 10]} />
            <meshStandardMaterial color="#3c2616" roughness={0.7} />
          </mesh>
        </group>

        {/* ── Left Arm (Gesturing arm) ───────────────────────────────────── */}
        <group ref={leftArmRef} position={[-0.32, 1.46, 0]} rotation={[0.08, 0, 0.14]}>
          <mesh position={[0, -0.18, 0]}>
            <capsuleGeometry args={[0.075, 0.24, 8, 12]} />
            <meshStandardMaterial color="#162640" roughness={0.78} />
          </mesh>
          {/* Turned gold-trimmed cuff */}
          <mesh position={[0, -0.38, 0.04]} rotation={[0.32, 0, 0]}>
            <cylinderGeometry args={[0.085, 0.07, 0.13, 12]} />
            <meshStandardMaterial color="#1b2d4c" roughness={0.75} />
          </mesh>
          <mesh position={[0, -0.34, 0.03]} rotation={[0.32, 0, 0]}>
            <torusGeometry args={[0.082, 0.01, 8, 16]} />
            <meshStandardMaterial color="#d8a840" roughness={0.3} metalness={0.85} />
          </mesh>
          {/* Gloved hand */}
          <mesh position={[0, -0.47, 0.08]}>
            <sphereGeometry args={[0.065, 12, 12]} />
            <meshStandardMaterial color="#2d1e15" roughness={0.7} />
          </mesh>
        </group>

        {/* ── Right Arm Holding Swinging 3D Brass Storm Lantern ──────────── */}
        <group ref={rightArmRef} position={[0.32, 1.46, 0]} rotation={[-0.58, 0.15, -0.22]}>
          <mesh position={[0, -0.17, 0]}>
            <capsuleGeometry args={[0.075, 0.22, 8, 12]} />
            <meshStandardMaterial color="#162640" roughness={0.78} />
          </mesh>
          <group position={[0, -0.34, 0.08]} rotation={[-0.42, 0, 0]}>
            <mesh position={[0, -0.06, 0]}>
              <cylinderGeometry args={[0.085, 0.072, 0.14, 12]} />
              <meshStandardMaterial color="#1b2d4c" roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.02, 0]}>
              <torusGeometry args={[0.083, 0.01, 8, 16]} />
              <meshStandardMaterial color="#d8a840" roughness={0.3} metalness={0.85} />
            </mesh>
            {/* Gloved hand gripping lantern ring */}
            <mesh position={[0, -0.16, 0]}>
              <sphereGeometry args={[0.068, 12, 12]} />
              <meshStandardMaterial color="#2d1e15" roughness={0.7} />
            </mesh>

            {/* ── Swinging 3D Brass & Glass Storm Lantern ── */}
            <group ref={lanternSwingRef} position={[0, -0.2, 0.02]} rotation={[1.0, 0, 0.2]}>
              {/* Top ring & dome cap */}
              <mesh position={[0, -0.02, 0]}>
                <torusGeometry args={[0.04, 0.008, 8, 16]} />
                <meshStandardMaterial color="#d6a53d" roughness={0.25} metalness={0.9} />
              </mesh>
              <mesh position={[0, -0.09, 0]}>
                <coneGeometry args={[0.11, 0.09, 8]} />
                <meshStandardMaterial color="#8f6922" roughness={0.35} metalness={0.85} />
              </mesh>
              {/* Translucent glowing glass chamber */}
              <mesh position={[0, -0.22, 0]}>
                <cylinderGeometry args={[0.082, 0.072, 0.19, 8]} />
                <meshPhysicalMaterial
                  color="#ffdf94"
                  emissive="#ff9f24"
                  emissiveIntensity={0.65}
                  transparent
                  opacity={0.52}
                  roughness={0.12}
                  metalness={0.05}
                />
              </mesh>
              {/* Inner flickering flame core */}
              <mesh ref={flameRef} position={[0, -0.23, 0]}>
                <coneGeometry args={[0.036, 0.095, 10]} />
                <meshStandardMaterial
                  color="#fff4c8"
                  emissive="#ffae30"
                  emissiveIntensity={3.2}
                  toneMapped={false}
                />
              </mesh>
              {/* Brass cage bars */}
              {([0, 1, 2, 3] as const).map((k) => {
                const a = (k * Math.PI) / 2 + Math.PI / 4;
                return (
                  <mesh key={k} position={[Math.cos(a) * 0.088, -0.22, Math.sin(a) * 0.088]}>
                    <cylinderGeometry args={[0.007, 0.007, 0.2, 6]} />
                    <meshStandardMaterial color="#9c7426" roughness={0.3} metalness={0.88} />
                  </mesh>
                );
              })}
              {/* Base plate */}
              <mesh position={[0, -0.33, 0]}>
                <cylinderGeometry args={[0.1, 0.09, 0.045, 8]} />
                <meshStandardMaterial color="#7d5c1e" roughness={0.35} metalness={0.85} />
              </mesh>
              {/* Real flickering point light emitted from the lantern */}
              <pointLight
                ref={lanternLightRef}
                position={[0, -0.22, 0.14]}
                color="#ffad3b"
                intensity={4.6}
                distance={7.5}
                decay={1.4}
              />
            </group>
          </group>
        </group>

        {/* ── Sculpted Head, Beard, Articulated Jaw & Tricorn Hat ────────── */}
        <group ref={headRef} position={[0, 1.72, 0.01]}>
          {/* Neck */}
          <mesh position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.072, 0.082, 0.14, 12]} />
            <meshStandardMaterial color="#c49574" roughness={0.78} />
          </mesh>

          {/* Cranium / Upper face */}
          <mesh position={[0, 0.03, 0]}>
            <sphereGeometry args={[0.175, 20, 18]} />
            <meshStandardMaterial color="#cf9f7c" roughness={0.72} />
          </mesh>

          {/* Sculpted brow ridge */}
          <mesh position={[0, 0.08, 0.145]}>
            <boxGeometry args={[0.21, 0.042, 0.06]} />
            <meshStandardMaterial color="#c08e6b" roughness={0.74} />
          </mesh>

          {/* Hooked sailor nose */}
          <mesh position={[0, 0.02, 0.18]} rotation={[0.28, 0, 0]}>
            <coneGeometry args={[0.03, 0.085, 8]} />
            <meshStandardMaterial color="#c79470" roughness={0.72} />
          </mesh>

          {/* Right eye (sharp glowing amber-gold iris) */}
          <group position={[0.062, 0.052, 0.155]}>
            <mesh>
              <sphereGeometry args={[0.026, 12, 12]} />
              <meshStandardMaterial color="#f5eedc" roughness={0.25} />
            </mesh>
            <mesh position={[0, 0, 0.018]}>
              <sphereGeometry args={[0.014, 10, 10]} />
              <meshStandardMaterial
                color="#f0a830"
                emissive="#c47412"
                emissiveIntensity={0.7}
                roughness={0.2}
              />
            </mesh>
          </group>

          {/* Left eye patch & leather diagonal strap */}
          <mesh position={[-0.062, 0.052, 0.162]} rotation={[0, -0.18, 0]}>
            <cylinderGeometry args={[0.036, 0.036, 0.018, 14]} />
            <meshStandardMaterial color="#141114" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.075, 0.01]} rotation={[0.18, 0, 0.34]}>
            <torusGeometry args={[0.178, 0.008, 6, 24]} />
            <meshStandardMaterial color="#1a1514" roughness={0.75} />
          </mesh>

          {/* Mustache */}
          {([-0.048, 0.048] as const).map((mx, i) => (
            <mesh
              key={i}
              position={[mx, -0.028, 0.168]}
              rotation={[0, 0, mx < 0 ? 0.25 : -0.25]}
            >
              <capsuleGeometry args={[0.022, 0.065, 6, 8]} />
              <meshStandardMaterial color="#3c3734" roughness={0.92} />
            </mesh>
          ))}

          {/* Articulated 3D Lower Jaw + Salt-and-Pepper Captain's Beard */}
          <group ref={jawRef} position={[0, -0.075, 0.04]}>
            <mesh position={[0, 0, 0.07]}>
              <boxGeometry args={[0.15, 0.075, 0.11]} />
              <meshStandardMaterial color="#b88866" roughness={0.78} />
            </mesh>
            {/* Full sculpted nautical beard */}
            <mesh position={[0, -0.075, 0.085]} rotation={[0.12, 0, 0]}>
              <coneGeometry args={[0.12, 0.2, 12]} />
              <meshStandardMaterial color="#3a3634" roughness={0.94} />
            </mesh>
            {/* Silver-streaked beard tip */}
            <mesh position={[0, -0.14, 0.1]}>
              <coneGeometry args={[0.055, 0.09, 10]} />
              <meshStandardMaterial color="#8f8b88" roughness={0.92} />
            </mesh>
          </group>

          {/* ── Sculpted Tricorn Pirate Hat ──────────────────────────────── */}
          <group position={[0, 0.155, -0.01]} rotation={[-0.08, 0, 0.04]}>
            {/* Hat crown */}
            <mesh position={[0, 0.09, 0]}>
              <cylinderGeometry args={[0.155, 0.185, 0.17, 16]} />
              <meshStandardMaterial color="#12141c" roughness={0.85} />
            </mesh>
            {/* Gold hat band */}
            <mesh position={[0, 0.025, 0]}>
              <cylinderGeometry args={[0.188, 0.19, 0.032, 16]} />
              <meshStandardMaterial color="#d8a842" roughness={0.3} metalness={0.85} />
            </mesh>
            {/* Three upturned tricorn brim panels */}
            {([0, (2 * Math.PI) / 3, (4 * Math.PI) / 3] as const).map((angle, idx) => (
              <group key={idx} rotation={[0, angle + Math.PI / 6, 0]}>
                <mesh position={[0, 0.06, 0.22]} rotation={[0.52, 0, 0]}>
                  <boxGeometry args={[0.38, 0.13, 0.026]} />
                  <meshStandardMaterial color="#151822" roughness={0.84} />
                </mesh>
                {/* Gold brim trim */}
                <mesh position={[0, 0.115, 0.25]} rotation={[0.52, 0, 0]}>
                  <boxGeometry args={[0.385, 0.018, 0.03]} />
                  <meshStandardMaterial color="#dfaf46" roughness={0.28} metalness={0.85} />
                </mesh>
              </group>
            ))}
            {/* Gold emblem pin on front brim */}
            <mesh position={[0, 0.09, 0.255]}>
              <octahedronGeometry args={[0.032, 0]} />
              <meshStandardMaterial
                color="#f0c85a"
                emissive="#8c6318"
                emissiveIntensity={0.4}
                roughness={0.25}
                metalness={0.9}
              />
            </mesh>
            {/* Sweeping crimson captain's feather plume */}
            <group position={[-0.17, 0.14, 0.04]} rotation={[0.25, -0.2, 0.55]}>
              <mesh position={[0, 0.12, 0]}>
                <capsuleGeometry args={[0.03, 0.24, 6, 10]} />
                <meshStandardMaterial color="#9e1b28" roughness={0.62} />
              </mesh>
              <mesh position={[-0.03, 0.26, -0.02]} rotation={[0.1, 0, 0.35]}>
                <coneGeometry args={[0.032, 0.14, 8]} />
                <meshStandardMaterial color="#c42736" roughness={0.58} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
