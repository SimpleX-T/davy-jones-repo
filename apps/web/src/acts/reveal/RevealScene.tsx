// Act V Creature Spotlight Showcase: clean full head-to-toe cathedral reveal of our gothic creature
// illuminated by atmospheric Three.js lighting, dimmed lab backdrop, and floating golden dust motes
// (no hard-edged geometric cones or discs).
import { useEffect } from 'react';
import type { CreatureData } from '@djr/shared';
import { LIGHT_SCALE } from '@/acts/voyage/VoyageScene';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { Motes } from '@/scenes/environments/Motes';
import type { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import { useFx } from '@/scenes/stage/fx';

export const REVEAL_SCALE = 1.0;

export function RevealScene({
  director,
  reducedMotion,
}: {
  creature: CreatureData;
  director: CameraDirector;
  reducedMotion: boolean;
}) {
  useEffect(() => {
    const fx = useFx.getState();
    fx.setGrade('reveal');
    fx.setDof(0);
    return () => useFx.getState().setDof(0);
  }, [reducedMotion]);

  return (
    <>
      <color attach="background" args={['#05070e']} />
      <fogExp2 attach="fog" args={['#05070e', 0.024]} />
      <ambientLight color="#303d58" intensity={0.5} />
      <DirectedCamera director={director} />

      {/* Warm cathedral spotlight from above + electric suture rim */}
      <spotLight
        position={[0.3, 8.5, 3.5]}
        angle={0.44}
        penumbra={0.55}
        color="#fff0d0"
        intensity={2.4 * LIGHT_SCALE * 2}
        distance={22}
        decay={1.0}
      />
      <pointLight position={[0, 1.5, 1.4]} color="#2eb8ff" intensity={3.5} distance={8} />

      {/* Subtle gothic laboratory cathedral backdrop dimmed behind the spotlight */}
      <GothicSprite
        src="/assets/art/lab-bg.webp"
        width={24}
        height={13.5}
        anchor={[0.5, 0.5]}
        position={[0, 1.4, -7.5]}
        tint="#283246"
        opacity={0.45}
        fog={false}
        renderOrder={-40}
        reducedMotion={reducedMotion}
      />

      {/* Full head-to-toe creature cleanly framed from y=0.12 to y=2.62 (center y=1.37) */}
      <group position={[0.45, 0.12, 0]} scale={REVEAL_SCALE}>
        <GothicSprite
          src="/assets/art/creature-body.png"
          width={1.32}
          height={2.52}
          anchor={[0.5, 0]}
          breathe
          renderOrder={300}
          fog={false}
          reducedMotion={reducedMotion}
        />
      </group>

      <Motes
        count={160}
        area={[7.5, 5, 4]}
        position={[0.4, 1.6, 0]}
        color="#e2c278"
        size={0.03}
        rise={0.045}
        reducedMotion={reducedMotion}
      />
      <Motes
        count={60}
        area={[2.8, 3.2, 2]}
        position={[0.45, 1.4, 0.4]}
        color="#40c4ff"
        size={0.025}
        rise={0.1}
        reducedMotion={reducedMotion}
      />
    </>
  );
}
