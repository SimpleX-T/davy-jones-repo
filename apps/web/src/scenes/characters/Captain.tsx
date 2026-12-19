// Sculpted 3D Pirate Captain powered by a real rigged Ready Player Me .glb humanoid
// (/assets/models/human-rpm.glb): bearded sculpted face with live mouthOpen lip-sync morphs,
// weathered gothic navy captain coat, natural skeletal breathing/gestures, and a glowing
// storm lantern mounted directly to his RightHand bone.
import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { createPortal, useFrame } from '@react-three/fiber';
import type { Group, Object3D, PointLight } from 'three';
import { MAX_JAW_DROP, MAX_JAW_ROT, SILENT_JAW, type JawDriver } from './lip-sync';
import { applyCaptainStyling, cloneRiggedScene, setBoneDelta, setMorph } from './glb-rig';
import type { Gesture } from '@/scenes/puppet/poses';

const CAPTAIN_GLB = '/assets/models/human-rpm.glb';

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

function StormLanternProp({ reducedMotion }: { reducedMotion: boolean }) {
  const lightRef = useRef<PointLight>(null);
  useFrame(({ clock }) => {
    if (!lightRef.current) return;
    const t = clock.elapsedTime;
    lightRef.current.intensity = reducedMotion
      ? 4.2
      : 4.2 + Math.sin(t * 5.2) * 0.5 + Math.sin(t * 11.4) * 0.2;
  });
  return (
    <group position={[0.02, 0.14, 0.04]} rotation={[-0.35, 0, Math.PI * 0.92]} scale={0.82}>
      {/* Brass bail handle ring */}
      <mesh position={[0, 0.03, 0]}>
        <torusGeometry args={[0.045, 0.008, 8, 16]} />
        <meshStandardMaterial color="#d4a442" roughness={0.28} metalness={0.9} />
      </mesh>
      <mesh position={[0, -0.03, 0]}>
        <coneGeometry args={[0.088, 0.068, 8]} />
        <meshStandardMaterial color="#8f6922" roughness={0.32} metalness={0.86} />
      </mesh>
      <mesh position={[0, -0.14, 0]}>
        <cylinderGeometry args={[0.072, 0.062, 0.16, 8]} />
        <meshPhysicalMaterial
          color="#ffe29c"
          emissive="#ff9e22"
          emissiveIntensity={1.6}
          transparent
          opacity={0.72}
          roughness={0.14}
        />
      </mesh>
      <mesh position={[0, -0.23, 0]}>
        <cylinderGeometry args={[0.085, 0.078, 0.036, 8]} />
        <meshStandardMaterial color="#7a591c" roughness={0.35} metalness={0.86} />
      </mesh>
      <pointLight
        ref={lightRef}
        position={[0, -0.14, 0.14]}
        color="#ffad3b"
        intensity={4.2}
        distance={7.5}
        decay={1.4}
      />
    </group>
  );
}

export function Captain({
  position = [0, 0, 0],
  scale = 1,
  flip = false,
  jaw = SILENT_JAW,
  gesture,
  reducedMotion = false,
}: CaptainProps) {
  const gltf = useGLTF(CAPTAIN_GLB);
  const rootRef = useRef<Group>(null);
  const gestureUntilRef = useRef(0);
  const gestureNameRef = useRef<Gesture>('rest');

  const rig = useMemo(() => {
    const instance = cloneRiggedScene(gltf.scene);
    applyCaptainStyling(instance);
    return instance;
  }, [gltf.scene]);

  useEffect(() => {
    if (!gesture || reducedMotion) return;
    gestureNameRef.current = gesture.name;
    gestureUntilRef.current = performance.now() + 1450;
  }, [gesture, reducedMotion]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const now = performance.now();
    const open = jaw.value(now);
    const k = reducedMotion ? 1 : Math.min(1, dt * 8);
    const gesturing = now < gestureUntilRef.current ? gestureNameRef.current : 'rest';

    if (rootRef.current && !reducedMotion) {
      rootRef.current.rotation.z = Math.sin(t * 0.78) * 0.015;
      rootRef.current.rotation.y = (flip ? -0.22 : 0.22) + Math.sin(t * 0.42) * 0.07;
    }

    // Breathing spine + expressive head motion
    const breathe = reducedMotion ? 0 : Math.sin(t * 1.45) * 0.025;
    setBoneDelta(rig, 'Spine', breathe * 0.5, 0, 0, k);
    setBoneDelta(rig, 'Spine1', breathe, gesturing === 'point' ? 0.14 : 0, 0, k);
    setBoneDelta(
      rig,
      'Head',
      (reducedMotion ? 0 : Math.sin(t * 0.9) * 0.04) - open * 0.06,
      (reducedMotion ? 0 : Math.sin(t * 0.55) * 0.14) + open * 0.06 * Math.sin(t * 2.8),
      reducedMotion ? 0 : Math.cos(t * 0.65) * 0.03,
      k,
    );

    // Natural relaxed arms (lowering RPM's A-pose comfortably to the sides)
    if (gesturing === 'point') {
      setBoneDelta(rig, 'LeftArm', -0.45, 0.22, -0.35, k);
      setBoneDelta(rig, 'LeftForeArm', -0.25, 0, 0.2, k);
    } else if (gesturing === 'shrug') {
      setBoneDelta(rig, 'LeftArm', -0.15, 0.15, -0.45, k);
      setBoneDelta(rig, 'LeftForeArm', -0.65, 0, 0.35, k);
    } else {
      setBoneDelta(rig, 'LeftArm', 0.44, 0.06, -0.16, k);
      setBoneDelta(rig, 'LeftForeArm', -0.2, 0, 0.2, k);
    }

    // Right arm comfortably lowered at side, holding the glowing storm lantern forward
    setBoneDelta(rig, 'RightArm', 0.36, -0.08, 0.16, k);
    setBoneDelta(rig, 'RightForeArm', -0.42, -0.1, -0.14, k);

    // Live facial morph targets for speech lip-sync!
    setMorph(rig, 'mouthOpen', open * 0.85);
    setMorph(rig, 'mouthSmile', 0.15 + open * 0.12);
  });

  const rightHandBone = rig.bones.get('RightHand');
  // human-rpm.glb is 1.87m tall → 1.14x gives ~2.13m matching scene camera framing.
  const modelScale = scale * 1.14;

  return (
    <group
      ref={rootRef}
      position={position}
      scale={[flip ? -modelScale : modelScale, modelScale, modelScale]}
      rotation={[0, flip ? -0.22 : 0.22, 0]}
    >
      <primitive object={rig.root} />
      {rightHandBone &&
        createPortal(<StormLanternProp reducedMotion={reducedMotion} />, rightHandBone)}
    </group>
  );
}

useGLTF.preload(CAPTAIN_GLB);
