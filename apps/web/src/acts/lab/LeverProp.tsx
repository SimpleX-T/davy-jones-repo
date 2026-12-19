// 3D Victorian Frankenstein Knife-Switch Breaker Lever (Act III):
// slate & forged-iron base, brass contact terminals, and heavy articulated steel lever
// with an illuminated crimson bakelite grip that ignites when all donor organs are stitched.
import { useEffect, useRef } from 'react';
import { Html } from '@react-three/drei';
import gsap from 'gsap';
import type { Group } from 'three';

export type LeverState = 'idle' | 'lit' | 'pulled';

export interface LeverPropProps {
  state: LeverState;
  position: [number, number, number];
  reducedMotion: boolean;
  onPull: () => void;
}

const REST = 0.62;
const PULLED = -0.68;

export function LeverProp({ state, position, reducedMotion, onPull }: LeverPropProps) {
  const arm = useRef<Group>(null);

  useEffect(() => {
    const g = arm.current;
    if (!g) return;
    const target = state === 'pulled' ? PULLED : REST;
    if (reducedMotion) {
      g.rotation.z = target;
      return;
    }
    const tw = gsap.to(g.rotation, {
      z: target,
      duration: state === 'pulled' ? 0.6 : 0.4,
      ease: state === 'pulled' ? 'power3.in' : 'back.out(2)',
    });
    return () => {
      tw.kill();
    };
  }, [state, reducedMotion]);

  const lit = state !== 'idle';

  return (
    <group position={position}>
      {/* Heavy Slate & Iron Switchboard Pedestal */}
      <mesh position={[0, 0.42, 0]}>
        <boxGeometry args={[0.74, 0.92, 0.28]} />
        <meshStandardMaterial color="#1f2430" roughness={0.55} metalness={0.62} />
      </mesh>
      {/* Brass corner rivets & dual contact jaws */}
      {([-0.24, 0.24] as const).map((x, i) => (
        <mesh key={i} position={[x, 0.72, 0.16]}>
          <cylinderGeometry args={[0.048, 0.058, 0.14, 10]} />
          <meshStandardMaterial
            color="#c8963c"
            emissive={state === 'pulled' ? '#4de4ff' : '#2a1d08'}
            emissiveIntensity={state === 'pulled' ? 2.2 : 0.2}
            roughness={0.28}
            metalness={0.9}
          />
        </mesh>
      ))}
      {/* Central copper fulcrum axle */}
      <mesh position={[0, 0.16, 0.15]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.14, 14]} />
        <meshStandardMaterial color="#b48432" roughness={0.3} metalness={0.88} />
      </mesh>

      {/* Articulated 3D Lever Arm & Illuminated Crimson Handle */}
      <group ref={arm} position={[0, 0.16, 0.19]} rotation-z={REST}>
        <mesh position={[0, 0.52, 0]}>
          <cylinderGeometry args={[0.036, 0.044, 1.05, 12]} />
          <meshStandardMaterial color="#808b9e" roughness={0.32} metalness={0.88} />
        </mesh>
        {/* Insulated glowing crimson bakelite grip sphere + crossbar */}
        <group position={[0, 1.08, 0]}>
          <mesh>
            <sphereGeometry args={[0.145, 16, 16]} />
            <meshStandardMaterial
              color={lit ? '#ff3a28' : '#781c14'}
              emissive={lit ? '#ff2a18' : '#280604'}
              emissiveIntensity={state === 'lit' ? 2.4 : state === 'pulled' ? 1.2 : 0.2}
              roughness={0.26}
              metalness={0.18}
              toneMapped={!lit}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.042, 0.042, 0.44, 12]} />
            <meshStandardMaterial
              color={lit ? '#ff4a38' : '#681912'}
              emissive={lit ? '#ff2614' : '#1e0402'}
              emissiveIntensity={state === 'lit' ? 1.6 : 0.2}
              roughness={0.32}
            />
          </mesh>
          {lit && (
            <pointLight
              color="#ff3824"
              intensity={state === 'lit' ? 6.5 : 2.5}
              distance={3.6}
            />
          )}
        </group>
      </group>

      {/* Clickable hit target */}
      <mesh
        position={[0, 0.65, 0.28]}
        visible={false}
        onPointerDown={(e) => {
          if (state !== 'lit') return;
          e.stopPropagation();
          onPull();
        }}
      >
        <planeGeometry args={[1.1, 1.7]} />
      </mesh>

      {state === 'lit' && (
        <Html position={[0, 1.82, 0.2]} center zIndexRange={[30, 20]}>
          <button
            type="button"
            className="btn btn--danger lever-prompt"
            onClick={onPull}
            data-testid="lever"
          >
            Pull the lever
          </button>
        </Html>
      )}
    </group>
  );
}
