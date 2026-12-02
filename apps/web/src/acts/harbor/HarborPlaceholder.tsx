import { useFrame } from '@react-three/fiber';
import { ParallaxLayer } from '@/scenes/environments/ParallaxLayer';
import { Motes } from '@/scenes/environments/Motes';
import { WaterPlane } from '@/scenes/environments/WaterPlane';
import { Captain } from '@/scenes/characters/Captain';
import { useReducedMotion } from '@/hooks/useReducedMotion';

// Placeholder 2.5D harbour: Act I is not specced yet (milestone 6). It exercises the sprite
// pipeline end to end: parallax layers, shader water, fog, particles and a cut-out puppet.
// Every sprite id below is absent from the manifest, so each renders as a coloured placeholder.
export function HarborPlaceholder() {
  const reducedMotion = useReducedMotion();

  // Pointer parallax: the camera trucks slightly; the layer stack does the rest.
  useFrame(({ camera, pointer }) => {
    const k = reducedMotion ? 0.15 : 1;
    camera.position.x += (pointer.x * 0.8 * k - camera.position.x) * 0.04;
    camera.position.y += (1.5 + pointer.y * 0.3 * k - camera.position.y) * 0.04;
    camera.lookAt(0, 1.1, -12);
  });

  return (
    <>
      <color attach="background" args={['#070d18']} />
      <fogExp2 attach="fog" args={['#0a1424', 0.028]} />
      <ambientLight intensity={0.12} color="#304868" />
      <directionalLight position={[-6, 9, -10]} intensity={0.35} color="#9fb4d8" />
      <pointLight position={[1.1, 1.9, 2.8]} intensity={3} distance={7} color="#f0a040" />

      <ParallaxLayer
        id="environments/harbor-moon"
        z={-80}
        y={16}
        size={{ w: 7, h: 7 }}
        placeholder={{ shape: 'oval', color: '#dfe6f0' }}
        fog={false}
        renderOrder={-30}
      />
      <ParallaxLayer
        id="environments/harbor-far-isles"
        z={-55}
        x={-6}
        y={-0.4}
        size={{ w: 120, h: 9 }}
        placeholder={{ shape: 'silhouette', color: '#13223a', seed: 3 }}
        renderOrder={-25}
      />
      <ParallaxLayer
        id="environments/harbor-wreck-mid"
        z={-24}
        x={9}
        y={-0.4}
        size={{ w: 16, h: 6 }}
        placeholder={{ shape: 'silhouette', color: '#1a2c44', seed: 11 }}
        renderOrder={-15}
      />

      <WaterPlane y={-0.55} reducedMotion={reducedMotion} />

      <ParallaxLayer
        id="props/harbor-dock"
        z={2.2}
        x={0.6}
        y={-0.3}
        size={{ w: 5, h: 0.32 }}
        placeholder={{ shape: 'rect', color: '#3a2a1e' }}
        lit
        renderOrder={0}
      />
      <Captain position={[0.4, -0.02, 2.5]} scale={0.95} reducedMotion={reducedMotion} />

      <Motes reducedMotion={reducedMotion} />
    </>
  );
}
