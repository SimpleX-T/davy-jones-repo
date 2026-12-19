// Act V 3D Creature Spotlight Showcase: full 3D orbital cathedral reveal of our conjured
// FrankensteinModel standing on an octagonal obsidian-and-brass pedestal under dramatic
// warm overhead spotlighting, electric rim light, and golden dust motes.
import { useEffect, useMemo } from 'react';
import type { CreatureData, DonorAssignment, Organ } from '@djr/shared';
import { LIGHT_SCALE } from '@/acts/voyage/VoyageScene';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { FrankensteinModel } from '@/scenes/characters/FrankensteinModel';
import { RevealPedestal3D } from '@/scenes/characters/FrankensteinProps';
import { Motes } from '@/scenes/environments/Motes';
import type { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import { useFx } from '@/scenes/stage/fx';

export const REVEAL_SCALE = 1.02;

export function RevealScene({
  creature,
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

  const donorMap = useMemo(() => {
    const out: Partial<Record<Organ, DonorAssignment>> = {};
    for (const d of creature.donors) out[d.organ] = d;
    return out;
  }, [creature.donors]);

  return (
    <>
      <color attach="background" args={['#05070e']} />
      <fogExp2 attach="fog" args={['#05070e', 0.024]} />
      <ambientLight color="#3a4c6e" intensity={0.75} />
      <directionalLight position={[4, 6, 5]} color="#ffe9c8" intensity={1.35} />
      <directionalLight position={[-4, 3, -4]} color="#40b8ff" intensity={1.25} />
      <DirectedCamera director={director} />

      {/* Warm cathedral spotlight from above + electric suture rim */}
      <spotLight
        position={[0.45, 8.8, 3.6]}
        angle={0.46}
        penumbra={0.55}
        color="#fff0d0"
        intensity={2.6 * LIGHT_SCALE * 2}
        distance={24}
        decay={1.0}
      />
      <pointLight position={[0.45, 1.7, 2.2]} color="#ffe6bc" intensity={4.2} distance={9} />
      <pointLight position={[0.45, 1.5, -1.8]} color="#2eb8ff" intensity={4.8} distance={9} />

      {/* Subtle gothic laboratory cathedral backdrop dimmed behind the spotlight */}
      <GothicSprite
        src="/assets/art/lab-bg.webp"
        width={24}
        height={13.5}
        anchor={[0.5, 0.5]}
        position={[0, 1.4, -7.5]}
        tint="#283246"
        opacity={0.42}
        fog={false}
        renderOrder={-40}
        reducedMotion={reducedMotion}
      />

      {/* Full 3D conjured Frankenstein standing heroically on its obsidian-and-gold pedestal */}
      <group position={[0.45, 0.16, 0]} scale={REVEAL_SCALE}>
        <RevealPedestal3D reducedMotion={reducedMotion} />
        <FrankensteinModel
          traits={creature.characterTraits}
          donors={donorMap}
          pose="reveal"
          reducedMotion={reducedMotion}
        />
      </group>

      <Motes
        count={160}
        area={[7.5, 5, 4]}
        position={[0.45, 1.6, 0]}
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
