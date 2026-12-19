// Act I: The Harbor 3D stage — panoramic gothic midnight pier (/assets/art/harbor-bg.webp),
// shimmering live shader ocean, swaying warm amber lantern pools, drifting spectral mist,
// and our Hero Captain standing on the timber pier waiting to set sail.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PointLight } from 'three';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { lineJaw } from '@/lib/say';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { Captain } from '@/scenes/characters/Captain';
import { Motes } from '@/scenes/environments/Motes';
import { WaterPlane } from '@/scenes/environments/WaterPlane';

export function HarborScene() {
  const reducedMotion = useReducedMotion();
  const lanternA = useRef<PointLight>(null);
  const lanternB = useRef<PointLight>(null);

  useFrame(({ camera, pointer, clock }) => {
    const t = clock.elapsedTime;
    const k = reducedMotion ? 0.12 : 1;
    camera.position.x += (pointer.x * 0.65 * k - camera.position.x) * 0.035;
    camera.position.y += (1.35 + pointer.y * 0.25 * k - camera.position.y) * 0.035;
    camera.position.z = 5.4;
    camera.lookAt(0, 1.15, -10);

    if (lanternA.current) {
      lanternA.current.intensity = reducedMotion ? 4.5 : 4.5 + Math.sin(t * 4.4) * 0.8;
    }
    if (lanternB.current) {
      lanternB.current.intensity = reducedMotion ? 2.8 : 2.8 + Math.sin(t * 3.1 + 1.4) * 0.6;
    }
  });

  return (
    <>
      <color attach="background" args={['#050912']} />
      <fogExp2 attach="fog" args={['#0d1626', 0.018]} />
      <ambientLight intensity={0.48} color="#4e6a94" />
      <directionalLight position={[4, 10, 6]} intensity={1.15} color="#c8dcf4" />
      <directionalLight position={[-5, 6, -6]} intensity={0.75} color="#7aa8d8" />
      <pointLight ref={lanternA} position={[-3.2, 2.5, 0.5]} color="#f5a830" distance={11} />
      <pointLight ref={lanternB} position={[1.4, 2.0, -3.5]} color="#e88c28" distance={9} />

      {/* Panoramic gothic moonlit harbor backdrop */}
      <GothicSprite
        src="/assets/art/harbor-bg.webp"
        width={29}
        height={16.2}
        anchor={[0.5, 0.5]}
        position={[0, 1.4, -10.5]}
        fog={false}
        renderOrder={-40}
        reducedMotion={reducedMotion}
      />

      {/* Live shimmering dark midnight water */}
      <WaterPlane y={-0.68} size={140} reducedMotion={reducedMotion} />

      {/* Hero Captain standing proudly on the midnight pier between the title and the charts */}
      <Captain
        position={[-0.38, -0.35, 1.55]}
        scale={1.16}
        jaw={lineJaw.captain}
        reducedMotion={reducedMotion}
      />

      {/* Rolling fog & moonlit sea-spray motes */}
      <Motes
        count={160}
        area={[18, 4.5, 10]}
        position={[0, 1.2, -2]}
        color="#a4c0dc"
        size={0.04}
        rise={0.07}
        reducedMotion={reducedMotion}
      />
      <Motes
        count={48}
        area={[4.5, 3, 2.5]}
        position={[-2.0, 1.3, 1.9]}
        color="#f5b848"
        size={0.028}
        rise={0.14}
        reducedMotion={reducedMotion}
      />
    </>
  );
}
