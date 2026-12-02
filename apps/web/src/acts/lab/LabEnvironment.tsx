// The lab as sprite layers at depth (lab 2.5D notes): back wall, storm skylight, rigging,
// Tesla coils, specimen jars, the slab and harness. Lights follow the art direction; physically
// based units are scaled by LIGHT_SCALE. Missing props render as placeholders and log
// [MISSING ASSET <id>] through SpritePart.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PointLight } from 'three';
import { LIGHT_SCALE } from '@/acts/voyage/VoyageScene';
import { Motes } from '@/scenes/environments/Motes';
import { ParallaxLayer } from '@/scenes/environments/ParallaxLayer';
import { SpritePart } from '@/scenes/puppet/SpritePart';
import { cinematic } from '@/scenes/stage/fx';

export const LAB_FOG = '#1a1428';

/** Lightning: the skylight point light jumps to intensity 20 for 80 ms (lab Req 1.4). */
export const labLightning = {
  listeners: new Set<() => void>(),
  strike() {
    this.listeners.forEach((l) => l());
  },
};

function Prop({
  id,
  pos,
  w,
  h,
  color,
  shape = 'rect',
  lit = true,
  order = -10,
  opacity,
}: {
  id: string;
  pos: [number, number, number];
  w: number;
  h: number;
  color: string;
  shape?: 'rect' | 'rounded' | 'oval' | 'silhouette';
  lit?: boolean;
  order?: number;
  opacity?: number;
}) {
  return (
    <group position={pos}>
      <SpritePart
        id={id}
        size={{ w, h }}
        anchor={{ x: 0.5, y: 1 }}
        placeholder={{ shape, color }}
        lit={lit}
        renderOrder={order}
        opacity={opacity}
      />
    </group>
  );
}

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
      flashUntil.current = performance.now() + 80;
      cinematic.lightning();
    };
    labLightning.listeners.add(strike);
    // The storm: a strike every 7–14 s (there is no SFX bus yet, so the storm drives itself).
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t = setTimeout(
        () => {
          if (!reducedMotion) labLightning.strike();
          schedule();
        },
        7000 + Math.random() * 7000,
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
    // Coils: 0–1.5 sine-driven (frozen at a steady glow under reduced motion).
    const flicker = reducedMotion ? 0.6 : 0.75 + 0.75 * Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1);
    const level = Math.min(1.5, Math.max(0, flicker) + s * 1.5);
    if (coilA.current) coilA.current.intensity = level * LIGHT_SCALE;
    if (coilB.current)
      coilB.current.intensity =
        (reducedMotion ? 0.6 : Math.min(1.5, 1.5 - flicker * 0.8 + s * 1.5)) * LIGHT_SCALE;
    if (sky.current)
      sky.current.intensity = performance.now() < flashUntil.current ? 20 * LIGHT_SCALE : 0;
  });

  return (
    <>
      <color attach="background" args={['#0c0a12']} />
      <fogExp2 attach="fog" args={[LAB_FOG, 0.015]} />
      <ambientLight color="#302838" intensity={0.35} />
      {/* Overhead arc lamp: sodium yellow, hard shadows (shadows are baked into the sprites). */}
      <spotLight
        position={[0, 7.5, 3]}
        angle={0.55}
        penumbra={0.25}
        color="#f0b040"
        intensity={1.5 * LIGHT_SCALE}
        distance={18}
        decay={1.2}
      />
      <pointLight
        position={[-6, 2, 3]}
        color="#2a2010"
        intensity={0.3 * LIGHT_SCALE}
        distance={12}
      />
      <pointLight
        position={[6, 2, 3]}
        color="#2a2010"
        intensity={0.3 * LIGHT_SCALE}
        distance={12}
      />
      <pointLight ref={coilA} position={[-5.2, 3.6, -1]} color="#40a0ff" distance={9} decay={1.4} />
      <pointLight ref={coilB} position={[5.2, 3.6, -1]} color="#40a0ff" distance={9} decay={1.4} />
      {/* Skylight fill (#202030, 0.2) and the lightning strike light. */}
      <pointLight
        position={[0, 7, -4]}
        color="#202030"
        intensity={0.2 * LIGHT_SCALE}
        distance={14}
      />
      <pointLight
        ref={sky}
        position={[0, 6.5, -3]}
        color="#d0e8ff"
        intensity={0}
        distance={20}
        decay={1}
      />

      {/* Back wall, skylight and floor. Prop positions are bottom-centre (anchor y = 1). */}
      <ParallaxLayer
        id="environments/lab-back-wall"
        z={-9}
        y={-6}
        size={{ w: 36, h: 18 }}
        placeholder={{ shape: 'rect', color: '#16121c' }}
        renderOrder={-60}
      />
      <ParallaxLayer
        id="environments/lab-skylight"
        z={-8.8}
        y={4.8}
        size={{ w: 3.4, h: 1.5 }}
        placeholder={{ shape: 'rounded', color: '#1a2030' }}
        renderOrder={-58}
      />
      <ParallaxLayer
        id="environments/lab-floor"
        z={-1}
        y={-5.2}
        size={{ w: 40, h: 1.9 }}
        placeholder={{ shape: 'rect', color: '#100c14' }}
        renderOrder={-50}
      />

      {/* Rigging and cables hanging from the ceiling. */}
      {[-3.0, -1.4, 1.6, 3.2].map((x, i) => (
        <Prop
          key={x}
          id={`props/lab-cable-${i % 2}`}
          pos={[x, 6.4 - (2 + (i % 2)), -5]}
          w={0.05}
          h={2 + (i % 2)}
          color="#2a2430"
          order={-40}
        />
      ))}

      {/* Tesla coils standing on the floor. */}
      {[-6.2, 6.2].map((x) => (
        <group key={x}>
          <Prop
            id="props/lab-tesla-coil"
            pos={[x, -3.3, -1.5]}
            w={0.8}
            h={5.2}
            color="#2c2834"
            shape="rounded"
            order={-20}
          />
          <Prop
            id="props/lab-tesla-crown"
            pos={[x, 1.75, -1.48]}
            w={1.2}
            h={0.42}
            color="#7a8ac0"
            shape="oval"
            lit={false}
            order={-19}
          />
        </group>
      ))}

      {/* Specimen jars with a sickly green glow. */}
      {[
        [-5.3, 0],
        [-4.7, 0],
        [4.8, 0],
        [5.4, 0],
      ].map(([x], i) => (
        <group key={i}>
          <Prop
            id="props/lab-specimen-jar"
            pos={[x!, -3.3, -1.2]}
            w={0.5}
            h={0.95}
            color="#3c7030"
            shape="rounded"
            lit={false}
            order={-15}
            opacity={0.8}
          />
          <pointLight
            position={[x!, -2.7, -0.8]}
            color="#60c040"
            intensity={0.25 * LIGHT_SCALE}
            distance={2.5}
          />
        </group>
      ))}

      {/* Operating slab under the hanging skeleton, and the harness above it. */}
      <Prop
        id="props/lab-operating-slab"
        pos={[0, -3.3, -0.4]}
        w={3.2}
        h={2.35}
        color="#2e2a34"
        order={-8}
      />
      <Prop
        id="props/lab-harness-frame"
        pos={[0, 4.6, -0.5]}
        w={2.8}
        h={0.16}
        color="#2a2630"
        order={-7}
      />
      {[-0.6, 0.6].map((x) => (
        <Prop
          key={x}
          id="props/lab-harness-chain"
          pos={[x, 2.1, -0.45]}
          w={0.05}
          h={2.5}
          color="#5a5260"
          order={-6}
        />
      ))}

      {!lowTier && (
        <Motes
          count={160}
          area={[14, 7, 4]}
          position={[0, 1.5, -1]}
          color="#9080a0"
          size={0.03}
          rise={0.04}
          reducedMotion={reducedMotion}
        />
      )}
    </>
  );
}
