// Gothic Victorian Frankenstein Lighthouse Laboratory: renders our full bespoke /assets/art/lab-bg.webp
// backdrop enhanced with live surging Tesla-coil lights, overhead sodium spotlight, dramatic skylight
// lightning flashes synchronized with procedural thunder, and drifting dust motes.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PointLight } from 'three';
import { LIGHT_SCALE } from '@/acts/voyage/VoyageScene';
import { soundscape } from '@/lib/audio';
import { GothicSprite } from '@/scenes/art/GothicSprite';
import { Motes } from '@/scenes/environments/Motes';
import { cinematic } from '@/scenes/stage/fx';

export const LAB_FOG = '#120f1e';

export const labLightning = {
  listeners: new Set<() => void>(),
  strike() {
    this.listeners.forEach((l) => l());
  },
};

export interface LabEnvironmentProps {
  reducedMotion: boolean;
  /** 0–1: coils surge during the lever sequence. */
  surge: number;
  lowTier: boolean;
}

export function LabEnvironment({ reducedMotion, surge, lowTier }: LabEnvironmentProps) {
  const coilA = useRef<PointLight>(null);
  const coilB = useRef<PointLight>(null);
  const sky = useRef<PointLight>(null);
  const flashUntil = useRef(0);
  const surgeRef = useRef(surge);

  useEffect(() => {
    surgeRef.current = surge;
  }, [surge]);

  useEffect(() => {
    const strike = () => {
      flashUntil.current = performance.now() + 110;
      cinematic.lightning();
      soundscape.playThunder();
    };
    labLightning.listeners.add(strike);
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t = setTimeout(
        () => {
          if (!reducedMotion) labLightning.strike();
          schedule();
        },
        9000 + Math.random() * 8000,
      );
    };
    schedule();
    return () => {
      clearTimeout(t);
      labLightning.listeners.delete(strike);
    };
  }, [reducedMotion]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const s = surgeRef.current;
    const flicker = reducedMotion ? 0.65 : 0.75 + 0.75 * Math.sin(t * 7.8) * Math.sin(t * 2.3 + 1);
    const level = Math.min(1.8, Math.max(0.1, flicker) + s * 1.8);
    if (coilA.current) coilA.current.intensity = level * LIGHT_SCALE;
    if (coilB.current)
      coilB.current.intensity =
        (reducedMotion ? 0.65 : Math.min(1.8, 1.5 - flicker * 0.7 + s * 1.8)) * LIGHT_SCALE;
    if (sky.current)
      sky.current.intensity = performance.now() < flashUntil.current ? 24 * LIGHT_SCALE : 0;
  });

  return (
    <>
      <color attach="background" args={['#08070f']} />
      <fogExp2 attach="fog" args={[LAB_FOG, 0.012]} />
      <ambientLight color="#4d4868" intensity={0.72} />
      <directionalLight position={[3, 7, 8]} color="#e6d6bc" intensity={0.95} />
      <directionalLight position={[-6, 5, 4]} color="#7ec4ff" intensity={0.65} />

      {/* Overhead sodium-amber surgical arc lamp */}
      <spotLight
        position={[0, 7.5, 3.2]}
        angle={0.58}
        penumbra={0.3}
        color="#f0b040"
        intensity={1.6 * LIGHT_SCALE}
        distance={20}
        decay={1.1}
      />
      <pointLight ref={coilA} position={[-6.0, 2.4, -1]} color="#40a8ff" distance={11} decay={1.3} />
      <pointLight ref={coilB} position={[6.0, 2.4, -1]} color="#40a8ff" distance={11} decay={1.3} />
      <pointLight
        ref={sky}
        position={[0, 6.8, -3]}
        color="#d8eeff"
        intensity={0}
        distance={24}
        decay={1}
      />

      {/* Full panoramic gothic Frankenstein laboratory illustration */}
      <GothicSprite
        src="/assets/art/lab-bg.webp"
        width={28.8}
        height={16.1}
        anchor={[0.5, 0.5]}
        position={[0, 1.15, -7.2]}
        fog={false}
        renderOrder={-60}
        reducedMotion={reducedMotion}
      />

      {/* Subtle emerald atmospheric glow from the specimen shelves */}
      <pointLight position={[-4.5, -1.8, -2]} color="#55d860" intensity={2.4} distance={5} />
      <pointLight position={[4.5, -1.8, -2]} color="#55d860" intensity={2.4} distance={5} />

      {!lowTier && (
        <Motes
          count={140}
          area={[15, 7.5, 4]}
          position={[0, 1.5, -1]}
          color="#a0c8ff"
          size={0.032}
          rise={0.05}
          reducedMotion={reducedMotion}
        />
      )}
    </>
  );
}
