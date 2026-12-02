import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Mesh } from 'three';

// Placeholder only — replaced when Act I is specced and built (milestone 6).
// Night-sea palette from .kiro/steering/art-direction.md.
export function HarborPlaceholder() {
  const lantern = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (lantern.current) lantern.current.position.y = 0.6 + Math.sin(clock.elapsedTime) * 0.05;
  });

  return (
    <>
      <color attach="background" args={['#05070c']} />
      <fog attach="fog" args={['#0a1220', 6, 30]} />
      <ambientLight intensity={0.05} color="#203048" />
      <directionalLight position={[-6, 8, -4]} intensity={0.3} color="#8090b0" />
      <pointLight position={[0, 0.8, 0]} intensity={2} distance={6} color="#f0a040" />
      <mesh ref={lantern} position={[0, 0.6, 0]}>
        <sphereGeometry args={[0.12, 24, 24]} />
        <meshStandardMaterial emissive="#f0a040" emissiveIntensity={2} color="#000" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.2, 0]}>
        <planeGeometry args={[80, 80, 1, 1]} />
        <meshStandardMaterial color="#071018" roughness={0.35} metalness={0.2} />
      </mesh>
    </>
  );
}
